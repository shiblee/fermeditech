<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\ApiError;
use App\Http\Controllers\Admin\CustomersController;
use App\Http\Controllers\Controller;
use App\Models\CustomerFile;
use App\Models\CustomerLocation;
use App\Models\CustomerRepairItem;
use App\Models\CustomerUser;
use App\Services\CustomerPortal;
use App\Services\Mail;
use App\Services\Settings;
use App\Support\Audit;
use App\Support\AuthContext;
use App\Support\Http;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * The customer portal (/api/customer): the organisation's repair jobs, devices, branches and documents. An account
 * limited to one branch sees only that branch. A personal account (no organisation) sees only the jobs and files
 * added to that person, and has no branches. Anything else is a 404.
 */
class CustomerAreaController extends Controller
{
    private const FILES = '/api/customer/files';

    private static function m(Request $request): CustomerUser
    {
        return $request->attributes->get('customer');
    }

    public function me(Request $request): JsonResponse
    {
        $m = self::m($request);
        $user = AuthContext::of($request)->user;
        $profile = \App\Models\CustomerProfile::with('company')->find($user->id);
        $company = $profile?->company;
        $logo = $company ? (\App\Http\Controllers\Admin\CompaniesController::logos([$company])[$company->id]['small'] ?? null) : null;

        return response()->json([
            'personal' => CustomerPortal::isPersonal($m),
            'organization' => CustomerPortal::isPersonal($m) ? null : CustomerPortal::organization($m->organization, self::FILES),
            'location' => $m->location_id ? ['id' => $m->location_id, 'name' => CustomerLocation::find($m->location_id)?->name ?? ''] : null,
            'user' => ['name' => $user->name, 'email' => $user->email, 'locale' => $user->locale, 'phone' => $user->phone ?? ''],
            'profile' => \App\Models\CustomerProfile::fieldsOf($profile),
            'company' => $company ? ['name' => $company->name, 'logo' => $logo] : null,
        ]);
    }

    /** Tiles per brand and every repair job (newest pickup first). */
    public function dashboard(Request $request): JsonResponse
    {
        $m = self::m($request);
        $jobs = CustomerPortal::jobsQuery($m)->with(['location', 'items'])->orderByDesc('pickup_date')->orderByDesc('created_at')->get();

        return response()->json([
            'brands' => CustomerPortal::brandCounts(CustomerPortal::jobsQuery($m)),
            'totals' => [
                'jobs' => $jobs->count(), 'devices' => $jobs->sum(fn ($j) => $j->items->count()),
                'openInvoices' => $jobs->where('invoice_status', 'OPEN')->count(), 'inProgress' => $jobs->whereIn('status', ['PICKED_UP', 'IN_REPAIR'])->count(),
            ],
            'jobs' => $jobs->map(fn ($j) => CustomerPortal::jobSummary($j))->values()->all(),
        ]);
    }

    public function job(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $j = CustomerPortal::jobsQuery(self::m($request))->with(['location', 'items', 'loans', 'organization'])->find($id) ?? throw ApiError::notFound('Repair');

        return response()->json(CustomerPortal::jobDetail($j, self::FILES));
    }

    /**
     * The customer sets the status of one of their repair jobs (any of the four). Fermeditech's customer service
     * address is e-mailed about the change, and it is written to the audit log.
     */
    public function updateJobStatus(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $status = (string) $request->input('status', '');
        if (! in_array($status, CustomersController::STATUSES, true)) {
            throw ApiError::badRequest('Choose a status', [['path' => 'status', 'message' => 'Choose a status']]);
        }
        $j = CustomerPortal::jobsQuery(self::m($request))->with('location')->find($id) ?? throw ApiError::notFound('Repair');
        $from = $j->status;
        if ($from !== $status) {
            $j->update(['status' => $status]);
            Audit::log($request, 'customer.job_status_by_customer', 'customer_repair_job', $j->id, ['from' => $from, 'to' => $status]);
            $staff = (string) (((array) (Settings::get('business.contact') ?? []))['customerServiceEmail'] ?? '');
            if ($staff !== '') {
                $labels = ['PLANNED' => 'Planned', 'PICKED_UP' => 'Picked up', 'IN_REPAIR' => 'In repair', 'DELIVERED' => 'Delivered'];
                $user = AuthContext::of($request)->user;
                $back = "/admin/jobs/{$j->id}";
                Mail::queue($staff, 'customer.job_status_by_customer', 'en', [
                    'name' => $user->name, 'email' => $user->email, 'orderNumber' => $j->order_number ?: '-', 'location' => $j->location?->name ?? '-',
                    'from' => $labels[$from] ?? $from, 'to' => $labels[$status], 'actionUrl' => config('fermeditech.web_origin').$back,
                ], 'customer_repair_job', $j->id, immediate: true);
            }
        }

        return response()->json(['ok' => true, 'status' => $j->status]);
    }

    public function locations(Request $request): JsonResponse
    {
        $m = self::m($request);
        if (CustomerPortal::isPersonal($m)) {
            return response()->json(['items' => []]);
        }
        $rows = CustomerPortal::locationsQuery($m)->withCount('jobs')->orderBy('name')->get();
        $devices = CustomerRepairItem::join('customer_repair_jobs as j', 'j.id', '=', 'customer_repair_items.job_id')
            ->where('j.organization_id', $m->organization_id)->selectRaw('j.location_id, COUNT(*) AS n')->groupBy('j.location_id')->pluck('n', 'location_id');

        return response()->json(['items' => $rows->map(fn ($l) => CustomerPortal::location($l) + ['jobs' => $l->jobs_count, 'devices' => (int) ($devices[$l->id] ?? 0)])->values()->all()]);
    }

    /** One branch: its details and every repaired device there, newest first. */
    public function location(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $m = self::m($request);
        $l = CustomerPortal::locationsQuery($m)->find($id) ?? throw ApiError::notFound('Branch');
        $jobs = CustomerPortal::jobsQuery($m)->where('location_id', $l->id)->with('items')->orderByDesc('pickup_date')->orderByDesc('created_at')->get();
        $files = CustomerPortal::files($jobs->pluck('work_order_file_id'));
        $rows = [];
        foreach ($jobs as $j) {
            foreach ($j->items as $i) {
                $rows[] = [
                    'id' => $i->id, 'jobId' => $j->id, 'orderNumber' => $j->order_number ?? '', 'date' => $j->pickup_date?->format('Y-m-d'),
                    'brand' => $i->brand, 'model' => $i->model ?? '', 'serialNumber' => $i->serial_number ?? '', 'runningHours' => $i->running_hours ?? '',
                    'workOrder' => CustomerPortal::fileRef($j->work_order_file_id, $files, self::FILES),
                ];
            }
        }

        return response()->json(['location' => CustomerPortal::location($l), 'repairs' => $rows]);
    }

    /** Fermeditech's contact details and the account's branch contacts. */
    public function contact(Request $request): JsonResponse
    {
        $c = (array) (Settings::get('business.contact') ?? []);

        return response()->json([
            'fermeditech' => ['phone' => (string) ($c['customerServicePhone'] ?? ''), 'emergencyPhone' => (string) ($c['emergencyPhone'] ?? ''), 'email' => (string) ($c['customerServiceEmail'] ?? ''),
                'address' => trim(implode(', ', array_filter([(string) ($c['street'] ?? ''), trim(($c['postalCode'] ?? '').' '.($c['city'] ?? ''))])))],
        ]);
    }

    /** A document or photo of the organisation, only when it belongs to something this account may see. */
    public function file(Request $request, string $id): Response
    {
        Http::uuid($id);
        $m = self::m($request);
        $personal = CustomerPortal::isPersonal($m);
        $f = ($personal ? CustomerFile::whereNull('organization_id')->where('owner_user_id', $m->user_id) : CustomerFile::where('organization_id', $m->organization_id))
            ->find($id) ?? throw ApiError::notFound('File');
        $org = $personal ? null : $m->organization;
        $visible = ($org && in_array($f->id, [$org->logo_file_id, $org->loan_terms_file_id], true))
            || CustomerPortal::jobsQuery($m)->where(fn ($q) => $q->where('work_order_file_id', $f->id)->orWhere('invoice_file_id', $f->id)
                ->orWhere('repair_invoice_file_id', $f->id)->orWhere('loan_invoice_file_id', $f->id)
                ->orWhereHas('items', fn ($i) => $i->where('photo_file_id', $f->id)))->exists();
        if (! $visible) {
            throw ApiError::notFound('File');
        }

        return CustomerPortal::send($f, $request->boolean('download'));
    }
}

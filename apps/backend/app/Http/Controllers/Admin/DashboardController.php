<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Document;
use App\Models\EmailLog;
use App\Models\HolidayRequest;
use App\Models\Inquiry;
use App\Models\Manufacturer;
use App\Models\Model;
use App\Models\PageTranslation;
use App\Models\Product;
use App\Models\RetentionPolicy;
use App\Models\ServiceRequest;
use App\Models\UnitAssignment;
use App\Services\Retention;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\AuthContext;
use App\Support\Http;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Admin: dashboard, audit log, monthly report and retention policies. */
class DashboardController extends Controller
{
    private const OPEN = ['COMPLETED', 'CLOSED', 'CANCELLED', 'RESOLVED'];

    public function dashboard(Request $request): JsonResponse
    {
        $a = AuthContext::of($request);
        $w = [];
        if ($a->can('pages.view')) {
            $w['content'] = ['awaitingReview' => PageTranslation::where('status', 'IN_REVIEW')->whereHas('page', fn ($q) => $q->whereNull('deleted_at'))->count()];
        }
        if ($a->can('products.view')) {
            $w['catalogue'] = ['products' => Product::count(), 'manufacturers' => Manufacturer::count(), 'manuals' => Document::where('type', '<>', 'CERTIFICATE')->where('status', '<>', 'ARCHIVED')->count()];
        }
        $count = fn (bool $ok, \Closure $run) => $ok ? $run() : null;
        $pair = fn ($total, $sub) => $total === null ? null : ['total' => $total, 'open' => $sub ?? 0];
        $svc = $a->can('service_requests.view');
        $brk = $a->can('breakdowns.view');
        $hol = $a->can('holiday.view');
        $inq = $a->can('inquiries.view');
        $w['totals'] = [
            'service' => $pair($count($svc, fn () => ServiceRequest::where('type', '<>', 'BREAKDOWN')->count()), $count($svc, fn () => ServiceRequest::where('type', '<>', 'BREAKDOWN')->whereNotIn('status', self::OPEN)->count())),
            'holiday' => $pair($count($hol, fn () => HolidayRequest::count()), $count($hol, fn () => HolidayRequest::whereNotIn('status', self::OPEN)->count())),
            'breakdowns' => $pair($count($brk, fn () => ServiceRequest::where('type', 'BREAKDOWN')->count()), $count($brk, fn () => ServiceRequest::where('type', 'BREAKDOWN')->whereNotIn('status', self::OPEN)->count())),
            'advice' => $pair($count($inq, fn () => Inquiry::where('type', 'CONSULTATION')->where('status', '<>', 'SPAM')->count()), $count($inq, fn () => Inquiry::where('type', 'CONSULTATION')->where('status', 'NEW')->whereNull('archived_at')->count())),
            'contact' => $pair($count($inq, fn () => Inquiry::where('type', '<>', 'CONSULTATION')->where('status', '<>', 'SPAM')->count()), $count($inq, fn () => Inquiry::where('type', '<>', 'CONSULTATION')->where('status', 'NEW')->whereNull('archived_at')->count())),
        ];
        if ($inq) {
            $w['inquiries'] = ['new' => Inquiry::whereNull('archived_at')->where('status', 'NEW')->where('type', '<>', 'CONSULTATION')->count(), 'adviceNew' => Inquiry::whereNull('archived_at')->where('status', 'NEW')->where('type', 'CONSULTATION')->count()];
        }
        if ($brk) {
            $w['service'] = ['openBreakdowns' => ServiceRequest::where('type', 'BREAKDOWN')->whereNotIn('status', self::OPEN)->count()];
        }
        if ($a->can('inventory.view')) {
            $late = UnitAssignment::whereNull('returned_at')->where('expected_return_at', '<', now())->orderBy('expected_return_at')->limit(10)->with('unit.product.translations')->get();
            $total = $late->count() < 10 ? $late->count() : UnitAssignment::whereNull('returned_at')->where('expected_return_at', '<', now())->count();
            $w['unitReturns'] = ['overdue' => $total, 'items' => $late->map(fn ($x) => [
                'reference' => $x->reference, 'expectedReturnAt' => Model::iso($x->expected_return_at), 'city' => $x->contact_city ?? '',
                'unit' => ['id' => $x->unit->id, 'serialNumber' => $x->unit->serial_number, 'productId' => $x->unit->product_id, 'product' => $x->unit->product->translations->firstWhere('locale', 'nl')?->name ?? $x->unit->product->translations->first()?->name ?? ''],
            ])->values()->all()];
        }
        if ($hol) {
            $w['holiday'] = [
                'toReview' => HolidayRequest::whereIn('status', ['SUBMITTED', 'UNDER_REVIEW'])->count(),
                'departingNotReady' => HolidayRequest::where('travel_from', '<=', now()->addDays(14))->where('travel_from', '>=', now())->whereIn('status', ['SUBMITTED', 'UNDER_REVIEW'])->count(),
            ];
        }
        if ($a->can('email_logs.view')) {
            $w['email'] = ['failed' => EmailLog::where('status', 'FAILED')->where('created_at', '>=', now()->subDays(7))->count()];
        }

        return response()->json(['widgets' => (object) $w]);
    }

    public function audit(Request $request): JsonResponse
    {
        $p = Http::pagination($request);
        $entityType = is_string($request->query('entityType')) ? $request->query('entityType') : null;
        $where = fn ($q) => $q->when($entityType, fn ($w) => $w->where('entity_type', $entityType))
            ->when($p['q'], fn ($w) => $w->where(fn ($x) => $x->where('action', 'like', "%{$p['q']}%")->orWhere('entity_id', 'like', "%{$p['q']}%")));
        $total = $where(AuditLog::query())->count();
        $items = $where(AuditLog::query());
        Http::sort($items, $p['sort'], [
            'when' => 'id', 'action' => 'action', 'record' => "CONCAT(entity_type, ' ', entity_id)",
            'who' => '(SELECT u.name FROM users u WHERE u.id = audit_logs.actor_id)',
        ]);
        $items = $items->orderByDesc('id')->skip(($p['page'] - 1) * $p['pageSize'])->take($p['pageSize'])->with('actor')->get();

        return response()->json(Http::paged($items->map(fn ($i) => array_merge($i->toApi(['actor']), [
            'id' => (int) $i->id, 'actor' => $i->actor ? ['name' => $i->actor->name, 'email' => $i->actor->email] : null,
        ]))->all(), $total, $p['page'], $p['pageSize']));
    }

    /** Month-by-month requests for the four services (Dashboard → Monthly progress), months in UTC. */
    public function monthly(Request $request): JsonResponse
    {
        $b = $request->validate(['months' => ['sometimes', 'integer', Rule::in([3, 6, 12])]], ['months.in' => 'Choose 3, 6 or 12 months']);
        $n = (int) ($b['months'] ?? 6);
        $now = now()->utc();
        $months = [];
        for ($i = $n - 1; $i >= 0; $i--) {
            $months[] = $now->copy()->startOfMonth()->subMonthsNoOverflow($i);
        }
        $from = $months[0];
        $rows = DB::select("SELECT month, SUM(service) AS service, SUM(holiday) AS holiday, SUM(breakdowns) AS breakdowns, SUM(advice) AS advice FROM (
            SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, type <> 'BREAKDOWN' AS service, 0 AS holiday, type = 'BREAKDOWN' AS breakdowns, 0 AS advice FROM service_requests WHERE created_at >= ?
            UNION ALL SELECT DATE_FORMAT(created_at, '%Y-%m'), 0, 1, 0, 0 FROM holiday_requests WHERE created_at >= ?
            UNION ALL SELECT DATE_FORMAT(created_at, '%Y-%m'), 0, 0, 0, 1 FROM inquiries WHERE type = 'CONSULTATION' AND status <> 'SPAM' AND created_at >= ?
        ) AS r GROUP BY month", [$from, $from, $from]);
        $by = collect($rows)->keyBy('month');

        return response()->json(['months' => $n, 'items' => array_map(function ($m) use ($by) {
            $key = $m->format('Y-m');
            $r = $by->get($key);

            return ['month' => $key, 'service' => (int) ($r->service ?? 0), 'holiday' => (int) ($r->holiday ?? 0), 'breakdowns' => (int) ($r->breakdowns ?? 0), 'advice' => (int) ($r->advice ?? 0)];
        }, $months)]);
    }

    public function retention(): JsonResponse
    {
        Retention::ensurePolicies();
        $rows = RetentionPolicy::all();
        $preview = Retention::apply(true);

        return response()->json(['items' => array_map(function ($d) use ($rows, $preview) {
            $r = $rows->firstWhere('entity', $d['entity']);

            return array_merge($d, ['retainDays' => $r->retain_days, 'isActive' => $r->is_active, 'lastRunAt' => Model::iso($r->last_run_at), 'lastResult' => $r->last_result, 'defaultDays' => $d['retainDays'], 'dueNow' => $preview[$d['entity']] ?? 0]);
        }, Retention::POLICIES)]);
    }

    public function updateRetention(Request $request, string $entity): JsonResponse
    {
        $def = collect(Retention::POLICIES)->firstWhere('entity', $entity) ?? throw ApiError::notFound('Policy');
        $b = $request->validate(['retainDays' => ['required', 'integer', 'min:1', 'max:3650'], 'isActive' => ['required', 'boolean']]);
        if ($b['retainDays'] < $def['minDays']) {
            throw ApiError::badRequest("Keep this data for at least {$def['minDays']} days");
        }
        Retention::ensurePolicies();
        $before = RetentionPolicy::where('entity', $entity)->first();
        RetentionPolicy::where('entity', $entity)->update(['retain_days' => $b['retainDays'], 'is_active' => $b['isActive'], 'updated_by' => Actor::id($request), 'updated_at' => now()]);
        Audit::log($request, 'retention.update', 'retention_policy', $entity, ['before' => ['retainDays' => $before?->retain_days, 'isActive' => $before?->is_active], 'after' => $b]);

        return response()->json(['ok' => true]);
    }

    public function runRetention(Request $request): JsonResponse
    {
        $b = $request->validate(['entity' => ['sometimes', 'nullable', 'string', 'max:40']]);
        $result = Retention::apply(false, $b['entity'] ?? null, true);
        Audit::log($request, 'retention.run', 'retention_policy', $b['entity'] ?? 'all', $result);

        return response()->json(['result' => $result]);
    }
}

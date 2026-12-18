<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\Model;
use App\Models\ServiceRequest;
use App\Models\ServiceStatusHistory;
use App\Services\ServiceRequests;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\AuthContext;
use App\Support\Contact;
use App\Support\Http;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Admin: service requests and breakdowns (modules/services/admin.routes.ts). */
class ServiceRequestsController extends Controller
{
    /** The statuses an admin can set, in their usual order (packages/shared SERVICE_STATUSES). */
    public const STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CLOSED', 'CANCELLED'];

    private static function perm(string $type, string $action): string
    {
        return ($type === 'BREAKDOWN' ? 'breakdowns' : 'service_requests').".{$action}";
    }

    /** Types the signed-in user may see (service requests and breakdowns are separate permissions). */
    private static function visibleTypes(Request $request): array
    {
        $a = AuthContext::of($request);
        $types = [];
        if ($a->can('service_requests.view')) {
            array_push($types, 'MAINTENANCE', 'REPAIR', 'INSTALLATION', 'INSPECTION');
        }
        if ($a->can('breakdowns.view')) {
            $types[] = 'BREAKDOWN';
        }
        if (! $types) {
            throw ApiError::forbidden('Missing permission: service_requests.view');
        }

        return $types;
    }

    private static function load(Request $request, string $id, string $action = 'view'): ServiceRequest
    {
        Http::uuid($id);
        $sr = ServiceRequest::find($id) ?? throw ApiError::notFound('Request');
        Actor::require($request, self::perm($sr->type, $action));

        return $sr;
    }

    public function index(Request $request): JsonResponse
    {
        $types = self::visibleTypes($request);
        $p = Http::pagination($request);
        $f = $request->validate([
            'type' => ['sometimes', 'nullable', Rule::in(ServiceRequests::TYPES)],
            'group' => ['sometimes', 'nullable', Rule::in(['service', 'breakdown'])],
            'status' => ['sometimes', 'nullable', 'string', 'max:30'],
            'state' => ['sometimes', Rule::in(['open', 'closed', 'all'])],
            'priority' => ['sometimes', 'nullable', Rule::in(['LOW', 'NORMAL', 'HIGH', 'URGENT'])],
        ]);
        $state = $f['state'] ?? 'open';
        $allowed = array_values(array_filter($types, fn ($t) => (empty($f['type']) || $t === $f['type']) && (empty($f['group']) || ($f['group'] === 'breakdown') === ($t === 'BREAKDOWN'))));
        // Every filter except the type: the per-type counts on the tabs use it too.
        $rest = function ($q) use ($f, $state, $p) {
            if (! empty($f['status'])) {
                $q->where('status', $f['status']);
            } elseif ($state === 'open') {
                $q->whereNotIn('status', ServiceRequests::CLOSED_STATUSES);
            } elseif ($state === 'closed') {
                $q->whereIn('status', ServiceRequests::CLOSED_STATUSES);
            }
            if (! empty($f['priority'])) {
                $q->where('priority', $f['priority']);
            }
            if ($p['q']) {
                $q->where(function ($w) use ($p) {
                    $s = "%{$p['q']}%";
                    $w->where('reference', 'like', $s)->orWhere('serial_number', 'like', $s)->orWhere('model_name', 'like', $s);
                    Contact::search($w, $p['q']);
                    $w->orWhere('issue_description', 'like', $s);
                });
            }

            return $q;
        };
        $main = fn () => $rest(ServiceRequest::whereIn('type', $allowed));
        $total = $main()->count();
        $rows = $main();
        Http::sort($rows, $p['sort'], [
            'reference' => 'reference', 'customer' => 'contact_name', 'status' => 'status', 'received' => 'created_at',
            'device' => "NULLIF(TRIM(CONCAT_WS(' ', manufacturer_name, model_name)), '')",
        ]);
        $rows = $rows->orderByDesc('created_at')->skip(($p['page'] - 1) * $p['pageSize'])->take($p['pageSize'])->get();
        $counts = ServiceRequest::whereIn('type', $allowed)->selectRaw('status, count(*) n')->groupBy('status')->pluck('n', 'status')->map(fn ($n) => (int) $n);
        $byType = $rest(ServiceRequest::whereIn('type', $types))->selectRaw('type, count(*) n')->groupBy('type')->pluck('n', 'type')->map(fn ($n) => (int) $n);

        return response()->json(array_merge(Http::paged($rows->map(fn ($r) => [
            'id' => $r->id, 'reference' => $r->reference, 'type' => $r->type, 'status' => $r->status, 'priority' => $r->priority,
            'createdAt' => Model::iso($r->created_at), 'respondedAt' => Model::iso($r->responded_at),
            'device' => implode(' ', array_filter([$r->manufacturer_name, $r->model_name])) ?: null, 'serialNumber' => $r->serial_number,
            'city' => ((array) ($r->service_location ?? []))['city'] ?? null, 'contact' => Contact::of($r),
        ])->all(), $total, $p['page'], $p['pageSize']), [
            'counts' => (object) $counts->all(), 'typeCounts' => (object) $byType->all(), 'statuses' => self::STATUSES, 'scope' => 'all',
        ]));
    }

    /** An admin creates a request (e.g. from a phone call). */
    public function store(Request $request): JsonResponse
    {
        $b = $request->validate([
            'type' => ['required', Rule::in(ServiceRequests::TYPES)],
            'name' => ['required', 'string', 'max:160'],
            'email' => ['required', 'email', 'max:200'],
            'locale' => ['sometimes', Rule::in(['nl', 'en'])],
            'manufacturerName' => ['sometimes', 'nullable', 'string', 'max:120'], 'modelName' => ['sometimes', 'nullable', 'string', 'max:160'], 'serialNumber' => ['sometimes', 'nullable', 'string', 'max:80'],
            'issueDescription' => ['required', 'string', 'min:3', 'max:3000'],
            'street' => ['sometimes', 'nullable', 'string', 'max:160'], 'postalCode' => ['sometimes', 'nullable', 'string', 'max:12'], 'city' => ['sometimes', 'nullable', 'string', 'max:80'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'preferredDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'priority' => ['sometimes', 'nullable', Rule::in(['LOW', 'NORMAL', 'HIGH', 'URGENT'])],
            'notifyCustomer' => ['sometimes', 'boolean'],
        ], ['name.required' => 'Enter the name', 'email.*' => 'Enter a valid e-mail address']);
        Actor::require($request, self::perm($b['type'], 'create'));
        $s = fn ($k) => trim((string) ($b[$k] ?? ''));
        $sr = DB::transaction(fn () => ServiceRequests::create([
            'type' => $b['type'], 'contactName' => $s('name'), 'contactEmail' => mb_strtolower($s('email')), 'contactPhone' => $s('phone') ?: null,
            'manufacturerName' => $s('manufacturerName') ?: null, 'modelName' => $s('modelName') ?: null, 'serialNumber' => $s('serialNumber') ?: null,
            'issueDescription' => $s('issueDescription'),
            'serviceLocation' => ['name' => $s('name'), 'street' => $s('street'), 'postalCode' => $s('postalCode'), 'city' => $s('city'), 'phone' => $s('phone')],
            'preferredDate' => $s('preferredDate') ? Carbon::parse($s('preferredDate'), 'UTC') : null, 'locale' => $b['locale'] ?? 'nl',
            'priority' => $b['priority'] ?? null, 'actorId' => Actor::id($request), 'source' => 'phone / admin',
        ]));
        Audit::log($request, 'service.create', 'service_request', $sr->id);
        if ($b['notifyCustomer'] ?? true) {
            ServiceRequests::notifyReceived($sr);
        }

        return response()->json(['id' => $sr->id, 'reference' => $sr->reference], 201);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $sr = self::load($request, $id);
        $history = ServiceStatusHistory::where('service_request_id', $sr->id)->orderByDesc('created_at')->get();
        $actors = Actor::names($history->pluck('actor_id'));
        Audit::log($request, 'service.view', 'service_request', $sr->id);

        return response()->json([
            'id' => $sr->id, 'reference' => $sr->reference, 'type' => $sr->type, 'status' => $sr->status, 'priority' => $sr->priority,
            'createdAt' => Model::iso($sr->created_at), 'preferredDate' => Model::iso($sr->preferred_date), 'issueDescription' => $sr->issue_description,
            'manufacturerName' => $sr->manufacturer_name, 'modelName' => $sr->model_name, 'serialNumber' => $sr->serial_number,
            'serviceLocation' => $sr->service_location, 'contact' => Contact::of($sr),
            'statuses' => self::STATUSES,
            'canChange' => AuthContext::of($request)->can(self::perm($sr->type, 'transition')),
            'statusHistory' => $history->map(fn ($h) => [
                'id' => $h->id, 'fromStatus' => $h->from_status, 'toStatus' => $h->to_status, 'note' => $h->note, 'notified' => ! $h->is_internal,
                'createdAt' => Model::iso($h->created_at), 'actor' => $actors[$h->actor_id] ?? null,
            ])->values()->all(),
        ]);
    }

    /** Sets the status (or adds a note); with notifyCustomer the sender gets the update by e-mail. */
    public function transition(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['to' => ['required', Rule::in(self::STATUSES)], 'note' => ['sometimes', 'nullable', 'string', 'max:2000'], 'notifyCustomer' => ['sometimes', 'boolean']]);
        $sr = self::load($request, $id, 'transition');
        $note = trim((string) ($b['note'] ?? ''));
        $notify = (bool) ($b['notifyCustomer'] ?? false);
        if ($b['to'] === $sr->status && $note === '') {
            throw ApiError::badRequest('Choose another status or write a note');
        }
        $now = now();
        $from = $sr->status;
        DB::transaction(function () use ($sr, $b, $note, $notify, $request, $now, $from) {
            $data = ['status' => $b['to']];
            if ($from === 'SUBMITTED' && $b['to'] !== 'SUBMITTED' && ! $sr->responded_at) {
                $data['responded_at'] = $now;
            }
            if ($b['to'] === 'COMPLETED') {
                $data['resolved_at'] = $now;
            } elseif (in_array($b['to'], ['SUBMITTED', 'UNDER_REVIEW', 'SCHEDULED', 'IN_PROGRESS'], true)) {
                $data['resolved_at'] = null;
            }
            $sr->forceFill($data)->save();
            ServiceStatusHistory::create(['service_request_id' => $sr->id, 'from_status' => $from, 'to_status' => $b['to'], 'note' => $note ?: null, 'is_internal' => ! $notify, 'actor_id' => Actor::id($request)]);
        });
        Audit::log($request, 'service.transition', 'service_request', $id, ['from' => $from, 'to' => $b['to'], 'notified' => $notify]);
        if ($notify) {
            ServiceRequests::notifyUpdate($sr, $b['to'], $note, "service:{$id}:{$b['to']}:".$now->getTimestampMs());
        }

        return response()->json(['ok' => true]);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $sr = self::load($request, $id, 'edit');
        $b = $request->validate([
            'priority' => ['required', Rule::in(['LOW', 'NORMAL', 'HIGH', 'URGENT'])],
            'issueDescription' => ['required', 'string', 'min:3', 'max:3000'],
            'preferredDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'workPerformed' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'partsRequired' => ['sometimes', 'array', 'max:50'], 'partsRequired.*.name' => ['required', 'string', 'max:160'], 'partsRequired.*.quantity' => ['required', 'integer', 'min:1', 'max:999'], 'partsRequired.*.partNumber' => ['sometimes', 'nullable', 'string', 'max:80'],
            'checklist' => ['sometimes', 'array', 'max:60'], 'checklist.*.item' => ['required', 'string', 'max:200'], 'checklist.*.done' => ['required', 'boolean'], 'checklist.*.note' => ['sometimes', 'nullable', 'string', 'max:300'],
            'costs' => ['sometimes', 'array', 'max:50'], 'costs.*.description' => ['required', 'string', 'max:200'], 'costs.*.amountCents' => ['required', 'integer', 'min:0', 'max:100000000'],
            'nextMaintenanceAt' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'requiresReplacement' => ['sometimes', 'boolean'],
        ]);
        if (in_array($sr->status, ServiceRequests::CLOSED_STATUSES, true) && ! in_array($sr->status, ['COMPLETED', 'RESOLVED'], true)) {
            throw ApiError::conflict('Closed requests cannot be changed. Set it to an open status first.');
        }
        $t = fn ($v) => trim((string) ($v ?? ''));
        $sr->forceFill([
            'priority' => $b['priority'], 'issue_description' => $t($b['issueDescription']),
            'preferred_date' => $t($b['preferredDate'] ?? '') ? Carbon::parse($b['preferredDate'], 'UTC') : null,
            'work_performed' => $t($b['workPerformed'] ?? '') ?: null,
            'parts_required' => array_map(fn ($x) => ['name' => $t($x['name']), 'quantity' => (int) $x['quantity'], 'partNumber' => $t($x['partNumber'] ?? '')], $b['partsRequired'] ?? []),
            'checklist' => array_map(fn ($x) => ['item' => $t($x['item']), 'done' => (bool) $x['done'], 'note' => $t($x['note'] ?? '')], $b['checklist'] ?? []),
            'costs' => array_map(fn ($x) => ['description' => $t($x['description']), 'amountCents' => (int) $x['amountCents']], $b['costs'] ?? []),
            'next_maintenance_at' => $t($b['nextMaintenanceAt'] ?? '') ? Carbon::parse($b['nextMaintenanceAt'], 'UTC') : null,
            'requires_replacement' => (bool) ($b['requiresReplacement'] ?? false),
        ])->save();
        Audit::log($request, 'service.update', 'service_request', $id);

        return response()->json(['ok' => true]);
    }
}

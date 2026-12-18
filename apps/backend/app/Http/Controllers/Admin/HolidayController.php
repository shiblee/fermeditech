<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\HolidayRequest;
use App\Models\HolidayStatusHistory;
use App\Models\Model;
use App\Models\ServiceDestination;
use App\Services\Holiday;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\AuthContext;
use App\Support\Contact;
use App\Support\Http;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Admin: holiday oxygen requests and delivery destinations (modules/holiday/routes.ts). */
class HolidayController extends Controller
{
    public const STATUSES = ServiceRequestsController::STATUSES;

    public function index(Request $request): JsonResponse
    {
        $p = Http::pagination($request);
        $f = $request->validate(['status' => ['sometimes', 'nullable', 'string', 'max:30']]);
        $where = function ($q) use ($f, $p) {
            if (! empty($f['status'])) {
                $q->where('status', $f['status']);
            }
            if ($p['q']) {
                $q->where(function ($w) use ($p) {
                    $w->where('reference', 'like', "%{$p['q']}%")->orWhere('destination_city', 'like', "%{$p['q']}%");
                    Contact::search($w, $p['q']);
                });
            }

            return $q;
        };
        $total = $where(HolidayRequest::query())->count();
        $rows = $where(HolidayRequest::query());
        Http::sort($rows, $p['sort'], ['reference' => 'reference', 'customer' => 'contact_name', 'travel' => 'travel_from', 'status' => 'status', 'received' => 'created_at']);
        $rows = $rows->orderByDesc('created_at')->skip(($p['page'] - 1) * $p['pageSize'])->take($p['pageSize'])->get();
        $counts = HolidayRequest::selectRaw('status, count(*) n')->groupBy('status')->pluck('n', 'status')->map(fn ($n) => (int) $n);

        return response()->json(array_merge(Http::paged($rows->map(fn ($h) => [
            'id' => $h->id, 'reference' => $h->reference, 'status' => $h->status, 'contact' => Contact::of($h),
            'travelFrom' => Model::iso($h->travel_from), 'travelTo' => Model::iso($h->travel_to), 'createdAt' => Model::iso($h->created_at),
        ])->all(), $total, $p['page'], $p['pageSize']), ['counts' => (object) $counts->all(), 'statuses' => self::STATUSES]));
    }

    private static function load(string $id): HolidayRequest
    {
        Http::uuid($id);

        return HolidayRequest::with(['history' => fn ($q) => $q->orderByDesc('created_at')])->find($id) ?? throw ApiError::notFound('Request');
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $h = self::load($id);
        $actors = Actor::names($h->history->pluck('actor_id'));
        Audit::log($request, 'holiday.view', 'holiday', $h->id); // contains health-related data
        $a = (array) ($h->destination_address ?? []);

        return response()->json([
            'id' => $h->id, 'reference' => $h->reference, 'status' => $h->status, 'createdAt' => Model::iso($h->created_at),
            'travelFrom' => Model::iso($h->travel_from), 'travelTo' => Model::iso($h->travel_to),
            'contact' => Contact::of($h), 'organization' => ($a['organization'] ?? '') ?: null, 'existingDevice' => $h->existing_device, 'notes' => $h->notes,
            'destination' => ['city' => $h->destination_city, 'country' => $h->destination_country, 'street' => ($a['street'] ?? '') ?: null, 'postalCode' => ($a['postalCode'] ?? '') ?: null],
            'statuses' => self::STATUSES, 'canChange' => AuthContext::of($request)->can('holiday.transition'),
            'statusHistory' => $h->history->map(fn ($x) => [
                'id' => $x->id, 'fromStatus' => $x->from_status, 'toStatus' => $x->to_status, 'note' => $x->note, 'notified' => ! $x->is_internal,
                'createdAt' => Model::iso($x->created_at), 'actor' => $actors[$x->actor_id] ?? null,
            ])->values()->all(),
        ]);
    }

    public function transition(Request $request, string $id): JsonResponse
    {
        $b = $request->validate(['to' => ['required', Rule::in(self::STATUSES)], 'note' => ['sometimes', 'nullable', 'string', 'max:2000'], 'notifyCustomer' => ['sometimes', 'boolean']]);
        $h = self::load($id);
        $note = trim((string) ($b['note'] ?? ''));
        $notify = (bool) ($b['notifyCustomer'] ?? false);
        if ($b['to'] === $h->status && $note === '') {
            throw ApiError::badRequest('Choose another status or write a note');
        }
        $now = now();
        $from = $h->status;
        DB::transaction(function () use ($h, $b, $note, $notify, $request, $from) {
            $h->forceFill(['status' => $b['to']])->save();
            HolidayStatusHistory::create(['request_id' => $h->id, 'from_status' => $from, 'to_status' => $b['to'], 'note' => $note ?: null, 'is_internal' => ! $notify, 'actor_id' => Actor::id($request)]);
        });
        Audit::log($request, 'holiday.transition', 'holiday', $id, ['from' => $from, 'to' => $b['to'], 'notified' => $notify]);
        if ($notify) {
            Holiday::notify($h, 'holiday.update', $b['to'], $note, "holiday:{$id}:{$b['to']}:".$now->getTimestampMs());
        }

        return response()->json(['ok' => true]);
    }

    /* ───── Destinations ───── */

    private static function destinationInput(Request $request): array
    {
        $b = $request->validate([
            'country' => ['required', 'string', 'size:2'], 'region' => ['sometimes', 'nullable', 'string', 'max:80'],
            'isCovered' => ['required', 'boolean'], 'leadTimeDays' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:180'],
            'partnerName' => ['sometimes', 'nullable', 'string', 'max:160'],
            'notes' => ['sometimes', 'array'], 'notes.nl' => ['sometimes', 'nullable', 'string', 'max:500'], 'notes.en' => ['sometimes', 'nullable', 'string', 'max:500'],
        ]);

        return [
            'country' => strtoupper(trim($b['country'])), 'region' => trim((string) ($b['region'] ?? '')) ?: null, 'is_covered' => (bool) $b['isCovered'],
            'lead_time_days' => $b['leadTimeDays'] ?? null, 'partner_name' => trim((string) ($b['partnerName'] ?? '')) ?: null,
            'notes' => ['nl' => trim((string) ($b['notes']['nl'] ?? '')), 'en' => trim((string) ($b['notes']['en'] ?? ''))],
        ];
    }

    public function destinations(): JsonResponse
    {
        return response()->json(['items' => ServiceDestination::orderBy('country')->orderBy('region')->get()->map->toApi()->all()]);
    }

    public function storeDestination(Request $request): JsonResponse
    {
        $d = ServiceDestination::create(self::destinationInput($request));
        Audit::log($request, 'destination.create', 'destination', $d->id);

        return response()->json($d->fresh()->toApi(), 201);
    }

    public function updateDestination(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $data = self::destinationInput($request);
        if (! ServiceDestination::whereKey($id)->exists()) {
            throw ApiError::notFound('Destination');
        }
        ServiceDestination::whereKey($id)->first()->forceFill($data)->save();
        Audit::log($request, 'destination.update', 'destination', $id);

        return response()->json(['ok' => true]);
    }

    public function destroyDestination(Request $request, string $id): Response
    {
        Http::uuid($id);
        ServiceDestination::whereKey($id)->delete();
        Audit::log($request, 'destination.delete', 'destination', $id);

        return response()->noContent();
    }
}

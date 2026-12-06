<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\InventoryUnit;
use App\Models\Model;
use App\Models\Product;
use App\Models\UnitEvent;
use App\Services\Ai;
use App\Services\Units;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\Http;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Units of a product (/api/admin/assignments): assign, return, history, AI summaries (modules/units/routes.ts). */
class UnitsController extends Controller
{
    /** YYYY-MM-DD as 12:00 UTC, or null. */
    private static function date(?string $v): ?Carbon
    {
        return $v ? Carbon::parse("{$v}T12:00:00Z") : null;
    }

    public function unit(string $id): JsonResponse
    {
        Http::uuid($id);

        return response()->json(array_merge(Units::history($id), ['aiEnabled' => Ai::enabled()]));
    }

    public function assign(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate([
            'contact' => ['required', 'array'],
            'contact.name' => ['required', 'string', 'max:160'],
            'contact.email' => ['sometimes', 'nullable', 'string', 'max:200', function ($a, $v, $fail) {
                if ($v !== null && $v !== '' && ! filter_var($v, FILTER_VALIDATE_EMAIL)) {
                    $fail('Enter a valid e-mail address');
                }
            }],
            'contact.phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'contact.street' => ['sometimes', 'nullable', 'string', 'max:160'], 'contact.postalCode' => ['sometimes', 'nullable', 'string', 'max:12'], 'contact.city' => ['sometimes', 'nullable', 'string', 'max:80'],
            'startDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'], 'expectedReturnAt' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ], ['contact.name.required' => 'Enter who receives the unit']);
        $c = array_map(fn ($v) => trim((string) ($v ?? '')), array_merge(['name' => '', 'email' => '', 'phone' => '', 'street' => '', 'postalCode' => '', 'city' => ''], $b['contact']));
        // Both dates are optional: no start date = today, no return date = open-ended.
        $startDate = self::date($b['startDate'] ?? null);
        $expected = self::date($b['expectedReturnAt'] ?? null);
        $today = now()->utc()->format('Y-m-d');
        $start = $startDate && $startDate->format('Y-m-d') !== $today ? $startDate : now();
        if ($expected && $expected->format('Y-m-d') < $start->copy()->utc()->format('Y-m-d')) {
            throw new ApiError(400, 'BAD_DATE', 'The return date is before the start date.', [['path' => 'expectedReturnAt', 'message' => 'The return date is before the start date.']]);
        }
        $out = Units::assign($id, $c, $start, $expected, trim((string) ($b['notes'] ?? '')), Actor::id($request));
        Audit::log($request, 'unit.assign', 'inventory_unit', $id, ['assignment' => $out['reference']]);

        return response()->json($out, 201);
    }

    public function return(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['condition' => ['required', Rule::in(Units::RETURN_CONDITIONS)], 'notes' => ['sometimes', 'nullable', 'string', 'max:1000'], 'returnedAt' => ['sometimes', 'date_format:Y-m-d']]);
        $out = Units::return($id, $b['condition'], trim((string) ($b['notes'] ?? '')), self::date($b['returnedAt'] ?? null), Actor::id($request));
        Audit::log($request, 'unit.return', 'inventory_unit', $id, ['assignment' => $out['reference'], 'condition' => $b['condition']]);

        return response()->json($out);
    }

    public function expectedReturn(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['expectedReturnAt' => ['present', 'nullable', 'date_format:Y-m-d']]);
        $d = self::date($b['expectedReturnAt']);
        Units::changeExpectedReturn($id, $d, Actor::id($request));
        Audit::log($request, 'unit.expected_return', 'inventory_unit', $id, ['expectedReturnAt' => Model::iso($d)]);

        return response()->json(['ok' => true]);
    }

    public function note(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['text' => ['required', 'string', 'min:2', 'max:1000']]);
        if (! InventoryUnit::whereKey($id)->exists()) {
            throw ApiError::notFound('Unit');
        }
        Units::addNote($id, trim($b['text']), Actor::id($request));
        Audit::log($request, 'unit.note', 'inventory_unit', $id);

        return response()->json(['ok' => true], 201);
    }

    /** Complete history of one product: every unit, its status, assignments and warning signs. */
    public function product(string $id): JsonResponse
    {
        Http::uuid($id);
        $product = Product::with(['translations', 'manufacturer'])->find($id) ?? throw ApiError::notFound('Product');
        $units = InventoryUnit::where('product_id', $id)->orderByDesc('updated_at')->limit(500)->with([
            'assignments' => fn ($q) => $q->orderByDesc('assigned_at')->limit(20),
            'events' => fn ($q) => $q->orderByDesc('created_at')->limit(1),
        ])->get();
        $events = UnitEvent::where('product_id', $id)->orderByDesc('created_at')->limit(100)->with('unit.product.translations')->get();

        return response()->json([
            'product' => ['id' => $product->id, 'name' => Units::productName($product->translations), 'modelNumber' => $product->model_number ?? '', 'sku' => $product->sku ?? '', 'manufacturer' => ['id' => $product->manufacturer_id, 'name' => $product->manufacturer->name]],
            'units' => $units->map(function ($u) {
                $open = $u->assignments->first(fn ($a) => ! $a->returned_at);

                return [
                    'id' => $u->id, 'serialNumber' => $u->serial_number, 'condition' => $u->condition, 'purpose' => $u->purpose, 'notes' => $u->notes ?? '',
                    'assignments' => $u->assignments->count(),
                    'flags' => Units::riskFlags($u->condition, $u->events->first()?->created_at ?? $u->created_at, $u->assignments),
                    'current' => $open ? [
                        'reference' => $open->reference, 'assignedAt' => Model::iso($open->assigned_at), 'expectedReturnAt' => Model::iso($open->expected_return_at),
                        'overdue' => $open->expected_return_at && $open->expected_return_at->lt(now()),
                        'contact' => ['name' => $open->contact_name, 'street' => $open->contact_street ?? '', 'postalCode' => $open->contact_postal_code ?? '', 'city' => $open->contact_city ?? ''],
                    ] : null,
                ];
            })->values()->all(),
            'events' => $events->map(fn ($e) => array_merge(['id' => $e->id, 'type' => $e->type, 'at' => Model::iso($e->created_at)], Units::describe($e->type, $e->data, 'en'), [
                'unit' => ['id' => $e->unit->id, 'serialNumber' => $e->unit->serial_number, 'product' => Units::productName($e->unit->product->translations)],
            ]))->values()->all(),
            'aiEnabled' => Ai::enabled(),
        ]);
    }

    public function insights(Request $request): JsonResponse
    {
        $b = $request->validate(['unitId' => ['sometimes', 'nullable', 'uuid'], 'productId' => ['sometimes', 'nullable', 'uuid'], 'manufacturerId' => ['sometimes', 'nullable', 'uuid']]);
        if (count(array_filter([$b['unitId'] ?? null, $b['productId'] ?? null, $b['manufacturerId'] ?? null])) !== 1) {
            throw ValidationException::withMessages(['scope' => 'Choose one unit, product or manufacturer']);
        }

        return response()->json(Units::aiSummary($b));
    }

    public function ask(Request $request): JsonResponse
    {
        $b = $request->validate(['question' => ['required', 'string', 'min:3', 'max:500'], 'productId' => ['sometimes', 'nullable', 'uuid'], 'manufacturerId' => ['sometimes', 'nullable', 'uuid']]);

        return response()->json(Units::aiAsk(trim($b['question']), $b));
    }
}

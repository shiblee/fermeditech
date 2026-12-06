<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\InventoryUnit;
use App\Models\Model;
use App\Models\Product;
use App\Models\StockMovement;
use App\Services\Units;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\Http;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Physical units (serial numbers) of products (modules/catalogue/inventory.routes.ts). Never public. */
class InventoryController extends Controller
{
    /** Conditions an admin can set by hand; ASSIGNED only through an assignment. */
    private const ALL_CONDITIONS = ['AVAILABLE', 'IN_MAINTENANCE', 'DAMAGED', 'RETIRED', 'ASSIGNED'];

    private const MOVEMENT_FOR = ['AVAILABLE' => 'RELEASE', 'IN_MAINTENANCE' => 'MAINTENANCE_IN', 'DAMAGED' => 'ADJUSTMENT', 'RETIRED' => 'WRITE_OFF'];

    public function index(Request $request): JsonResponse
    {
        $p = Http::pagination($request);
        $f = $request->validate(['productId' => ['sometimes', 'nullable', 'uuid'], 'condition' => ['sometimes', 'nullable', Rule::in(self::ALL_CONDITIONS)]]);
        $where = function ($q) use ($f, $p) {
            if (! empty($f['productId'])) {
                $q->where('product_id', $f['productId']);
            }
            if (! empty($f['condition'])) {
                $q->where('condition', $f['condition']);
            }
            if ($p['q']) {
                $q->where('serial_number', 'like', "%{$p['q']}%");
            }

            return $q;
        };
        $total = $where(InventoryUnit::query())->count();
        $rows = $where(InventoryUnit::query())->orderByDesc('created_at')->skip(($p['page'] - 1) * $p['pageSize'])->take($p['pageSize'])
            ->with(['product.manufacturer', 'product.translations' => fn ($q) => $q->where('locale', 'nl')])->get();
        $summary = InventoryUnit::when(! empty($f['productId']), fn ($q) => $q->where('product_id', $f['productId']))
            ->selectRaw('`condition` c, count(*) n')->groupBy('condition')->pluck('n', 'c')->map(fn ($n) => (int) $n);

        return response()->json(array_merge(Http::paged($rows->map(fn ($u) => [
            'id' => $u->id, 'serialNumber' => $u->serial_number, 'condition' => $u->condition, 'purpose' => $u->purpose, 'notes' => $u->notes ?? '',
            'product' => ['id' => $u->product_id, 'name' => $u->product->translations->first()?->name ?? '', 'manufacturer' => $u->product->manufacturer->name],
            'updatedAt' => Model::iso($u->updated_at),
        ])->all(), $total, $p['page'], $p['pageSize']), ['summary' => (object) $summary->all()]));
    }

    public function store(Request $request): JsonResponse
    {
        $b = $request->validate([
            'productId' => ['required', 'uuid'], 'serialNumber' => ['required', 'string', 'min:1', 'max:80'],
            'purpose' => ['sometimes', Rule::in(['SALE', 'LOAN', 'SPARE'])], 'notes' => ['sometimes', 'nullable', 'string', 'max:500'],
        ]);
        $input = ['productId' => $b['productId'], 'serialNumber' => trim($b['serialNumber']), 'purpose' => $b['purpose'] ?? 'LOAN', 'notes' => trim((string) ($b['notes'] ?? ''))];
        if (! Product::whereKey($input['productId'])->exists()) {
            throw ApiError::badRequest('Unknown product');
        }
        $actor = Actor::id($request);
        $unit = DB::transaction(function () use ($input, $actor) {
            $u = InventoryUnit::create(['product_id' => $input['productId'], 'serial_number' => $input['serialNumber'], 'purpose' => $input['purpose'], 'notes' => $input['notes'] ?: null, 'condition' => 'AVAILABLE']);
            StockMovement::create(['unit_id' => $u->id, 'type' => 'RECEIPT', 'actor_id' => $actor]);
            Units::recordEvent($u->id, 'RECEIVED', ['purpose' => $input['purpose']], $actor);

            return $u;
        });
        Audit::log($request, 'inventory_unit.create', 'inventory_unit', $unit->id, $input);

        return response()->json(['id' => $unit->id], 201);
    }

    /** Condition changes always write a stock movement in the same transaction. */
    public function update(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['condition' => ['required', Rule::in(self::ALL_CONDITIONS)], 'notes' => ['sometimes', 'nullable', 'string', 'max:500'], 'reference' => ['sometimes', 'nullable', 'string', 'max:60']]);
        $input = ['condition' => $b['condition'], 'notes' => trim((string) ($b['notes'] ?? '')), 'reference' => trim((string) ($b['reference'] ?? ''))];
        $cur = InventoryUnit::find($id) ?? throw ApiError::notFound('Unit');
        if ($cur->condition === 'RETIRED' && $input['condition'] !== 'RETIRED') {
            throw ApiError::badRequest('Retired units cannot be reactivated');
        }
        if ($cur->condition === 'ASSIGNED' && $input['condition'] !== 'ASSIGNED') {
            throw ApiError::badRequest('This unit is with a customer. Register the return first (Assignments).');
        }
        if ($cur->condition !== 'ASSIGNED' && $input['condition'] === 'ASSIGNED') {
            throw ApiError::badRequest('Use Assign to customer to hand a unit to a customer.');
        }
        $from = $cur->condition;
        $actor = Actor::id($request);
        DB::transaction(function () use ($cur, $input, $from, $actor, $id) {
            $cur->forceFill(['condition' => $input['condition'], 'notes' => $input['notes'] ?: null])->save();
            if ($from !== $input['condition']) {
                StockMovement::create(['unit_id' => $id, 'type' => self::MOVEMENT_FOR[$input['condition']], 'reference' => $input['reference'] ?: null, 'actor_id' => $actor]);
                Units::recordEvent($id, 'CONDITION_CHANGED', ['from' => $from, 'to' => $input['condition'], 'context' => $input['reference'] ?: null], $actor);
            }
        });
        Audit::log($request, 'inventory_unit.update', 'inventory_unit', $id, ['before' => ['condition' => $from], 'after' => $input]);

        return response()->json(['ok' => true]);
    }

    public function movements(string $id): JsonResponse
    {
        Http::uuid($id);

        return response()->json(['items' => StockMovement::where('unit_id', $id)->orderByDesc('created_at')->limit(100)->get()->map->toApi()->all()]);
    }
}

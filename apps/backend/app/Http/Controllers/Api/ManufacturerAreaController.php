<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\InventoryUnit;
use App\Models\Manufacturer;
use App\Models\Model;
use App\Models\Product;
use App\Models\UnitEvent;
use App\Services\Manufacturers;
use App\Services\Units;
use App\Support\AuthContext;
use App\Support\Http;
use App\Support\Text;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The manufacturer area (/api/manufacturer): its own products and every unit of them, with status, city, dates and
 * history. Never the name, e-mail, phone or street of the person who has a unit, and never internal notes.
 * Another manufacturer's product or unit is a 404.
 */
class ManufacturerAreaController extends Controller
{
    private static function mid(Request $request): string
    {
        return AuthContext::of($request)->user->manufacturer_id;
    }

    private static function name(iterable $t): string
    {
        $t = collect($t);

        return $t->firstWhere('locale', 'en')?->name ?? $t->firstWhere('locale', 'nl')?->name ?? $t->first()?->name ?? '';
    }

    private static function event(UnitEvent $e, bool $withUnit = false): array
    {
        return array_merge(['id' => $e->id, 'type' => $e->type, 'at' => Model::iso($e->created_at)], Units::describe($e->type, $e->data, 'en'),
            $withUnit && $e->unit ? ['unit' => ['id' => $e->unit->id, 'serialNumber' => $e->unit->serial_number]] : []);
    }

    public function me(Request $request): JsonResponse
    {
        $m = Manufacturer::withCount('products')->find(self::mid($request)) ?? throw ApiError::notFound('Manufacturer');
        $logo = Manufacturers::logos([$m])[$m->id] ?? null;

        return response()->json([
            'manufacturer' => ['id' => $m->id, 'name' => $m->name, 'productCount' => $m->products_count, 'logo' => $logo ? ['url' => $logo['url'], 'small' => $logo['small']] : null],
            'email' => AuthContext::of($request)->user->email,
        ]);
    }

    public function products(Request $request): JsonResponse
    {
        $rows = Product::where('manufacturer_id', self::mid($request))->with(['translations', 'inventoryUnits.assignments' => fn ($q) => $q->whereNull('returned_at')])->get();
        $now = now();
        $items = $rows->map(function ($p) use ($now) {
            $units = $p->inventoryUnits;
            $count = fn ($c) => $units->where('condition', $c)->count();

            return [
                'id' => $p->id, 'name' => self::name($p->translations), 'modelNumber' => $p->model_number ?? '', 'isActive' => $p->is_active,
                'units' => $units->count(), 'available' => $count('AVAILABLE'), 'assigned' => $count('ASSIGNED'), 'inMaintenance' => $count('IN_MAINTENANCE') + $count('DAMAGED'),
                'overdue' => $units->filter(fn ($u) => $u->assignments->contains(fn ($a) => $a->expected_return_at && $a->expected_return_at->lt($now)))->count(),
            ];
        })->sort(fn ($a, $b) => Text::compare($a['name'], $b['name']))->values()->all();

        return response()->json(['items' => $items]);
    }

    public function product(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $p = Product::where('manufacturer_id', self::mid($request))->with('translations')->find($id) ?? throw ApiError::notFound('Product');
        $units = InventoryUnit::where('product_id', $p->id)->orderBy('serial_number')->with(['assignments' => fn ($q) => $q->orderByDesc('assigned_at')])->get();
        $events = UnitEvent::whereHas('unit', fn ($u) => $u->where('product_id', $p->id))->where('type', '<>', 'NOTE')->orderByDesc('created_at')->limit(100)->with('unit')->get();

        return response()->json([
            'product' => ['id' => $p->id, 'name' => self::name($p->translations), 'modelNumber' => $p->model_number ?? ''],
            'units' => $units->map(function ($u) {
                $open = $u->assignments->first(fn ($a) => ! $a->returned_at);

                return ['id' => $u->id, 'serialNumber' => $u->serial_number, 'condition' => $u->condition, 'purpose' => $u->purpose, 'since' => Model::iso($u->created_at),
                    'timesAssigned' => $u->assignments->count(), 'current' => $open ? Units::manufacturerAssignment($open) : null];
            })->values()->all(),
            'events' => $events->map(fn ($e) => self::event($e, true))->values()->all(),
        ]);
    }

    public function unit(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $u = InventoryUnit::whereHas('product', fn ($p) => $p->where('manufacturer_id', self::mid($request)))->with([
            'product.translations', 'assignments' => fn ($q) => $q->orderByDesc('assigned_at'),
            'events' => fn ($q) => $q->where('type', '<>', 'NOTE')->orderByDesc('created_at')->limit(300),
        ])->find($id) ?? throw ApiError::notFound('Unit');
        $assignments = $u->assignments->map(fn ($a) => Units::manufacturerAssignment($a));

        return response()->json([
            'unit' => ['id' => $u->id, 'serialNumber' => $u->serial_number, 'condition' => $u->condition, 'purpose' => $u->purpose, 'since' => Model::iso($u->created_at)],
            'product' => ['id' => $u->product->id, 'name' => self::name($u->product->translations), 'modelNumber' => $u->product->model_number ?? ''],
            'stats' => ['assignments' => $assignments->count(), 'daysAssigned' => $assignments->sum('days'), 'returns' => $assignments->filter(fn ($a) => $a['returnedAt'])->count()],
            'current' => $assignments->first(fn ($a) => ! $a['returnedAt']),
            'assignments' => $assignments->values()->all(),
            'events' => $u->events->map(fn ($e) => self::event($e))->values()->all(),
        ]);
    }
}

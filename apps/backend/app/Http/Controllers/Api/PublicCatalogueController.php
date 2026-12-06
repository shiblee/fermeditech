<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\CategoryTranslation;
use App\Models\Document;
use App\Models\Media;
use App\Models\MenuItem;
use App\Models\Model;
use App\Models\Product;
use App\Models\ProductAttribute;
use App\Models\ProductAttributeValue;
use App\Models\ProductDocument;
use App\Models\ProductTranslation;
use App\Services\Catalogue;
use App\Services\Languages;
use App\Support\Text;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * /api/public/catalogue: anonymous catalogue data for the website (modules/catalogue/public.routes.ts).
 * Only active, catalogue-listed products with a text in the requested language are ever returned.
 */
class PublicCatalogueController extends Controller
{
    private const CACHE = 'public, max-age=30, stale-while-revalidate=120';

    private function json(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status)->header('Cache-Control', self::CACHE);
    }

    private function listRelations(): array
    {
        return ['manufacturer', 'category.translations', 'translations', 'images' => fn ($q) => $q->orderByDesc('is_primary')->orderBy('sort_order')];
    }

    /** Position of each category in the header Products menu. */
    private function categoryMenuOrder(): array
    {
        $order = [];
        $items = MenuItem::whereHas('menu', fn ($q) => $q->where('key', 'header'))->where('link_type', 'CATEGORY')->whereNotNull('category_id')
            ->orderBy('sort_order')->orderBy('id')->get(['category_id']);
        foreach ($items as $i) {
            $order[$i->category_id] ??= count($order);
        }

        return $order;
    }

    public function categories(Request $request): JsonResponse
    {
        $locale = Languages::require($request->query('locale'));
        $rows = Category::where('is_active', true)->with('translations')->withCount(['products' => fn ($p) => Catalogue::live($p, $locale)])->get();
        $menuOrder = $this->categoryMenuOrder();
        $rank = fn ($id) => $menuOrder[$id] ?? PHP_INT_MAX;
        $nameIn = fn ($c) => $c->translations->firstWhere('locale', $locale)?->name ?? '';
        // Same sequence as the Products menu; categories not in the menu follow alphabetically.
        $rows = $rows->sort(fn ($a, $b) => ($rank($a->id) <=> $rank($b->id)) ?: Text::compare($nameIn($a), $nameIn($b), $locale))->values();
        $items = [];
        foreach ($rows as $c) {
            $t = $c->translations->firstWhere('locale', $locale);
            if (! $t) {
                continue;
            }
            $items[] = [
                'id' => $c->id, 'name' => $t->name, 'slug' => $t->slug, 'seo' => $t->seo, 'productCount' => $c->products_count,
                'path' => Catalogue::categoryPath($locale, $t->slug),
                'alternates' => $c->translations->map(fn ($o) => ['locale' => $o->locale, 'path' => Catalogue::categoryPath($o->locale, $o->slug)])->values()->all(),
            ];
        }

        return $this->json(['items' => $items]);
    }

    public function products(Request $request): JsonResponse
    {
        $f = $request->validate([
            'locale' => ['required', 'string'],
            'category' => ['sometimes', 'nullable', 'string', 'max:120'],
            'manufacturer' => ['sometimes', 'nullable', 'string', 'max:120'],
            'availability' => ['sometimes', 'nullable', 'string', 'max:200'],
            'available' => ['sometimes', 'nullable', Rule::in(['purchase', 'rental', 'koop', 'huur'])],
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'sort' => ['sometimes', Rule::in(['featured', 'name', 'manufacturer'])],
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000'],
            'pageSize' => ['sometimes', 'integer', 'min:1', 'max:48'],
        ]);
        $locale = Languages::require($f['locale']);
        $sort = $f['sort'] ?? 'featured';
        $page = (int) ($f['page'] ?? 1);
        $pageSize = (int) ($f['pageSize'] ?? 12);
        $q = trim((string) ($f['q'] ?? ''));
        $category = ! empty($f['category']) ? CategoryTranslation::where('locale', $locale)->where('slug', $f['category'])->first() : null;
        if (! empty($f['category']) && ! $category) {
            return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'Category not found']], 404);
        }
        $availability = array_values(array_intersect(explode(',', (string) ($f['availability'] ?? '')), Catalogue::AVAILABILITY));
        $manufacturers = array_values(array_filter(explode(',', (string) ($f['manufacturer'] ?? '')), 'strlen'));
        $available = $f['available'] ?? null;

        // Facets use every filter except their own (standard faceted search).
        $scope = function ($query) use ($locale, $q, $category) {
            Catalogue::live($query, $locale);
            if ($q !== '') {
                $query->where(fn ($w) => $w->where('model_number', 'like', "%{$q}%")
                    ->orWhereHas('manufacturer', fn ($m) => $m->where('name', 'like', "%{$q}%"))
                    ->orWhereHas('translations', fn ($t) => $t->where('locale', $locale)->where(fn ($x) => $x->where('name', 'like', "%{$q}%")->orWhere('short_description', 'like', "%{$q}%"))));
            }
            if ($category) {
                $query->where('category_id', $category->category_id);
            }

            return $query;
        };
        $purpose = function ($query) use ($available) {
            if (in_array($available, ['purchase', 'koop'], true)) {
                $query->where('sale_enabled', true);
            } elseif (in_array($available, ['rental', 'huur'], true)) {
                $query->where('rental_enabled', true);
            }

            return $query;
        };
        $withAvailability = fn ($query) => $availability ? $query->whereIn('availability', $availability) : $query;
        $withManufacturers = fn ($query) => $manufacturers ? $query->whereHas('manufacturer', fn ($m) => $m->whereIn('slug', $manufacturers)) : $query;

        // Specification filters: spec_<key>=true for yes/no, spec_<key>_max=<n> for numbers.
        $filterable = ProductAttribute::where('is_filterable', true)->get()->sort(Catalogue::byGroupAndLabel($locale))->values();
        $specConditions = [];
        foreach ($filterable as $a) {
            if ($a->data_type === 'BOOLEAN' && $request->query("spec_{$a->key}") === 'true') {
                $specConditions[] = fn ($query) => $query->whereHas('attributes', fn ($v) => $v->where('attribute_id', $a->id)->where('value_bool', true));
            }
            $max = $request->query("spec_{$a->key}_max");
            if ($a->data_type === 'NUMBER' && $max !== null && $max !== '' && is_numeric($max)) {
                $specConditions[] = fn ($query) => $query->whereHas('attributes', fn ($v) => $v->where('attribute_id', $a->id)->where('value_number', '<=', (float) $max));
            }
        }
        $main = $withManufacturers($withAvailability($purpose($scope(Product::query()))));
        foreach ($specConditions as $c) {
            $c($main);
        }
        $all = (clone $main)->with($this->listRelations())->orderBy('created_at')->get();
        $total = $all->count();
        $manuFacet = $withAvailability($purpose($scope(Product::query())))->with('manufacturer')->get();
        $availFacet = $withManufacturers($purpose($scope(Product::query())))->selectRaw('availability, count(*) as n')->groupBy('availability')->get();

        $specFacets = [];
        if ($filterable->isNotEmpty()) {
            $productIds = $scope(Product::query())->pluck('id');
            $specValues = ProductAttributeValue::whereIn('attribute_id', $filterable->pluck('id'))->whereIn('product_id', $productIds)->get();
            foreach ($filterable as $a) {
                $vals = $specValues->where('attribute_id', $a->id);
                if ($vals->isEmpty()) {
                    continue;
                }
                $facet = ['key' => $a->key, 'dataType' => $a->data_type, 'unit' => $a->unit, 'label' => ((array) $a->labels)[$locale] ?? $a->key];
                if ($a->data_type === 'NUMBER') {
                    $nums = $vals->pluck('value_number')->filter(fn ($n) => $n !== null && is_numeric($n))->map(fn ($n) => (float) $n);
                    $facet['min'] = self::num($nums->min());
                    $facet['max'] = self::num($nums->max());
                } else {
                    $facet['count'] = $vals->filter(fn ($v) => $v->value_bool)->count();
                }
                $specFacets[] = $facet;
            }
        }

        $name = fn ($p) => $p->translations->firstWhere('locale', $locale)?->name ?? '';
        $sorted = $all->sort(function ($a, $b) use ($sort, $name, $locale) {
            return match ($sort) {
                'name' => Text::compare($name($a), $name($b), $locale),
                'manufacturer' => Text::compare($a->manufacturer->name, $b->manufacturer->name) ?: Text::compare($name($a), $name($b), $locale),
                default => ((int) $b->is_featured - (int) $a->is_featured) ?: ($a->created_at <=> $b->created_at),
            };
        })->values();
        $pageRows = $sorted->slice(($page - 1) * $pageSize, $pageSize)->values();

        $manuCounts = [];
        foreach ($manuFacet as $p) {
            $m = $p->manufacturer;
            if (! $m->is_active) {
                continue; // inactive manufacturers are not offered as a filter
            }
            $manuCounts[$m->slug] ??= ['name' => $m->name, 'slug' => $m->slug, 'count' => 0];
            $manuCounts[$m->slug]['count']++;
        }
        $manuList = array_values($manuCounts);
        usort($manuList, fn ($a, $b) => Text::compare($a['name'], $b['name']));

        return $this->json([
            'items' => Catalogue::cards($pageRows, $locale),
            'total' => $total,
            'page' => $page,
            'pageSize' => $pageSize,
            'pageCount' => max(1, (int) ceil($total / $pageSize)),
            'facets' => [
                'manufacturers' => $manuList,
                'availability' => $availFacet->map(fn ($a) => ['value' => $a->availability, 'count' => (int) $a->n])->values()->all(),
                'specs' => $specFacets,
            ],
            'category' => $category ? ['id' => $category->category_id, 'name' => $category->name, 'slug' => $category->slug, 'seo' => $category->seo] : null,
        ]);
    }

    /** A number as JSON: whole numbers without decimals (as JavaScript's Number). */
    private static function num(mixed $n): int|float|null
    {
        if ($n === null) {
            return null;
        }
        $f = (float) $n;

        return floor($f) == $f && abs($f) < PHP_INT_MAX ? (int) $f : $f;
    }

    private static function specValue($a): mixed
    {
        return $a->value_number !== null ? self::num($a->value_number) : ($a->value_bool !== null ? (bool) $a->value_bool : $a->value_text);
    }

    public function product(Request $request, string $slug): JsonResponse
    {
        $locale = Languages::require($request->query('locale'));
        $slug = substr($slug, 0, 200);
        $t = ProductTranslation::where('locale', $locale)->where('slug', $slug)->with([
            'product.manufacturer', 'product.category.translations', 'product.translations',
            'product.images' => fn ($q) => $q->orderByDesc('is_primary')->orderBy('sort_order'),
            'product.documents' => fn ($q) => $q->orderBy('sort_order'),
            'product.documents.document.versions.media',
            'product.attributes.attribute',
            'product.relatedFrom.to.manufacturer', 'product.relatedFrom.to.category.translations', 'product.relatedFrom.to.translations',
            'product.relatedFrom.to.images' => fn ($q) => $q->orderByDesc('is_primary'),
        ])->first();
        $p = $t?->product;
        if (! $t || ! $p || ! Catalogue::isLive($p)) {
            $availableIn = [];
            foreach (ProductTranslation::where('slug', $slug)->with('product.translations')->get() as $o) {
                if (! Catalogue::isLive($o->product)) {
                    continue;
                }
                foreach ($o->product->translations as $x) {
                    if ($x->locale !== $locale) {
                        $availableIn[] = ['locale' => $x->locale, 'path' => Catalogue::productPath($x->locale, $x->slug), 'title' => $x->name];
                    }
                }
            }

            return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'Product not found'], 'availableIn' => $availableIn], 404);
        }
        $media = Media::whereIn('id', $p->images->pluck('media_id'))->get()->keyBy('id');
        $relatedLive = $p->relatedFrom->filter(fn ($r) => Catalogue::isLive($r->to) && $r->to->translations->contains('locale', $locale))->map(fn ($r) => $r->to)->values();
        foreach ($relatedLive as $r) {
            $r->setRelation('images', $r->images->take(1));
        }
        $cat = $p->category?->translations->firstWhere('locale', $locale);
        $byGroup = Catalogue::byGroupAndLabel($locale);

        return $this->json(['product' => [
            'id' => $p->id, 'name' => $t->name, 'slug' => $t->slug, 'shortDescription' => $t->short_description, 'fullDescription' => $t->full_description,
            'keyFeatures' => $t->key_features ?? [], 'intendedUse' => $t->intended_use, 'safetyInfo' => $t->safety_info, 'warrantyInfo' => $t->warranty_info,
            'seo' => $t->seo, 'updatedAt' => Model::iso($t->updated_at),
            'manufacturer' => ['name' => $p->manufacturer->name],
            'modelNumber' => $p->model_number, 'sku' => $p->sku, 'availability' => $p->availability,
            'saleEnabled' => $p->sale_enabled, 'rentalEnabled' => $p->rental_enabled, 'maintenanceEnabled' => $p->maintenance_enabled,
            'category' => $cat ? ['name' => $cat->name, 'slug' => $cat->slug, 'path' => Catalogue::categoryPath($locale, $cat->slug)] : null,
            'images' => $p->images->filter(fn ($i) => $media->has($i->media_id))->map(fn ($i) => Catalogue::mediaUrls($media->get($i->media_id), $locale))->values()->all(),
            'documents' => $p->documents->filter(fn ($d) => $d->document->status === 'PUBLISHED' && $d->document->visibility === 'PUBLIC')
                ->map(fn ($d) => ['id' => $d->document->id, 'type' => $d->document->type, 'title' => Catalogue::label($d->document->title, $locale), 'language' => $d->document->locale, 'file' => Catalogue::currentFile($d->document)])->values()->all(),
            'specs' => $p->attributes->sort(fn ($a, $b) => $byGroup($a->attribute, $b->attribute))
                ->map(fn ($a) => ['group' => $a->attribute->group, 'label' => ((array) $a->attribute->labels)[$locale] ?? $a->attribute->key, 'unit' => $a->attribute->unit, 'value' => self::specValue($a)])->values()->all(),
            'related' => Catalogue::cards($relatedLive, $locale),
            'alternates' => $p->translations->map(fn ($x) => ['locale' => $x->locale, 'path' => Catalogue::productPath($x->locale, $x->slug)])->values()->all(),
        ]]);
    }

    public function compare(Request $request): JsonResponse
    {
        $locale = Languages::require($request->query('locale'));
        $ids = array_values(array_filter(explode(',', (string) $request->query('ids', '')), 'strlen'));
        if (count($ids) > 4 || array_filter($ids, fn ($id) => ! Str::isUuid($id))) {
            throw \Illuminate\Validation\ValidationException::withMessages(['ids' => 'Invalid product ids']);
        }
        $rows = Catalogue::live(Product::whereIn('id', $ids), $locale)->with(array_merge($this->listRelations(), ['attributes.attribute']))->get();
        foreach ($rows as $r) {
            $r->setRelation('images', $r->images->take(1));
        }
        $cards = collect(Catalogue::cards($rows, $locale))->keyBy('id');
        $attrs = [];
        foreach ($rows as $r) {
            foreach ($r->attributes as $a) {
                $attrs[$a->attribute->key] = ['key' => $a->attribute->key, 'label' => ((array) $a->attribute->labels)[$locale] ?? $a->attribute->key, 'unit' => $a->attribute->unit, 'group' => $a->attribute->group];
            }
        }
        $attrs = array_values($attrs);
        usort($attrs, fn ($a, $b) => strcmp($a['group'], $b['group']) ?: Text::compare($a['label'], $b['label'], $locale));
        $items = [];
        foreach ($ids as $id) {
            $c = $cards->get($id);
            $r = $rows->firstWhere('id', $id);
            if (! $c || ! $r) {
                continue;
            }
            $specs = [];
            foreach ($r->attributes as $a) {
                $specs[$a->attribute->key] = $a->value_number !== null ? self::num($a->value_number) : ($a->value_bool ?? $a->value_text);
            }
            $items[] = array_merge($c, ['specs' => (object) $specs]);
        }

        return response()->json(['items' => $items, 'attributes' => $attrs]);
    }

    public function featured(Request $request): JsonResponse
    {
        $locale = Languages::require($request->query('locale'));
        $ids = array_slice(array_values(array_filter(explode(',', (string) $request->query('ids', '')), fn ($x) => Str::isUuid($x))), 0, 12);
        $limit = (int) ($request->validate(['limit' => ['sometimes', 'integer', 'min:1', 'max:12']])['limit'] ?? 6);
        $load = function ($scope, ?int $take) use ($locale) {
            $q = Catalogue::live($scope, $locale)->with($this->listRelations())->orderBy('created_at');
            if ($take) {
                $q->limit($take);
            }
            $rows = $q->get();
            foreach ($rows as $r) {
                $r->setRelation('images', $r->images->take(1));
            }

            return $rows;
        };
        $rows = $ids ? $load(Product::whereIn('id', $ids), null) : $load(Product::where('is_featured', true), $limit);
        // No products chosen and none marked "featured": show the first live catalogue products instead.
        if (! $ids && $rows->isEmpty()) {
            $rows = $load(Product::query(), $limit);
        }
        $ordered = $ids
            ? collect($ids)->flatMap(fn ($id) => $rows->where('id', $id))->values()
            : $rows->sort(fn ($a, $b) => ((int) $b->is_featured - (int) $a->is_featured) ?: ($a->created_at <=> $b->created_at))->values();

        return $this->json(['items' => Catalogue::cards($ordered, $locale)]);
    }

    /** Product manuals of live products. */
    public function manuals(Request $request): JsonResponse
    {
        $locale = Languages::require($request->query('locale'));
        $rows = ProductDocument::whereHas('document', fn ($d) => $d->where('type', 'MANUAL')->where('status', 'PUBLISHED')->where('visibility', 'PUBLIC'))
            ->whereHas('product', fn ($p) => Catalogue::live($p, $locale))
            ->with(['document.versions.media', 'product.manufacturer', 'product.translations'])->get();
        $items = $rows->map(function ($r) use ($locale) {
            $t = $r->product->translations->firstWhere('locale', $locale);

            return [
                'id' => $r->document->id, 'product' => $t->name, 'productPath' => Catalogue::productPath($locale, $t->slug), 'manufacturer' => $r->product->manufacturer->name,
                'title' => Catalogue::label($r->document->title, $locale), 'language' => $r->document->locale, 'file' => Catalogue::currentFile($r->document),
            ];
        })->sort(fn ($a, $b) => Text::compare($a['manufacturer'], $b['manufacturer']) ?: Text::compare($a['product'], $b['product']))->values()->all();

        return $this->json(['items' => $items]);
    }

    /** Certificates: published, public and not expired, newest first. */
    public function certificates(Request $request): JsonResponse
    {
        $locale = Languages::require($request->query('locale'));
        $rows = Document::where('type', 'CERTIFICATE')->where('status', 'PUBLISHED')->where('visibility', 'PUBLIC')
            ->where(fn ($w) => $w->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->orderByDesc('created_at')->with('versions.media')->get();
        $items = [];
        foreach ($rows as $d) {
            $file = Catalogue::currentFile($d);
            if (! $file) {
                continue;
            }
            $title = ((array) $d->title)[$locale] ?? '';
            if ($title === '') {
                $title = (string) (collect((array) $d->title)->first(fn ($v) => (bool) $v) ?? '');
            }
            $items[] = ['id' => $d->id, 'title' => $title, 'expiresAt' => Model::iso($d->expires_at), 'file' => $file];
        }

        return $this->json(['items' => $items]);
    }

    /** Equipment we maintain and repair (names only; active products). */
    public function supported(Request $request): JsonResponse
    {
        $locale = Languages::require($request->query('locale'));
        $rows = Product::where('is_active', true)->where('maintenance_enabled', true)->whereHas('translations', fn ($t) => $t->where('locale', $locale))
            ->with(['manufacturer', 'category.translations' => fn ($q) => $q->where('locale', $locale), 'translations'])->orderBy('created_at')->get();

        return $this->json(['items' => $rows->map(function ($p) use ($locale) {
            $t = $p->translations->firstWhere('locale', $locale);

            return ['id' => $p->id, 'name' => $t->name, 'manufacturer' => $p->manufacturer->name, 'category' => $p->category?->translations->first()?->name ?? '', 'path' => $p->is_catalogue_listed ? Catalogue::productPath($locale, $t->slug) : null];
        })->values()->all()]);
    }
}

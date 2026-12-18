<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\CategoryTranslation;
use App\Models\Document;
use App\Models\Manufacturer;
use App\Models\Media;
use App\Models\Product;
use App\Models\ProductAttribute;
use App\Models\ProductAttributeValue;
use App\Models\ProductDocument;
use App\Models\ProductImage;
use App\Models\ProductRelationship;
use App\Models\ProductTranslation;
use App\Services\Catalogue;
use App\Services\Languages;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\Csv;
use App\Support\Http;
use App\Support\Sanitize;
use App\Support\Slugs;
use App\Support\Text;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Admin: products (modules/catalogue/products.routes.ts). */
class ProductsController extends Controller
{
    private static function localeParam(mixed $v): string
    {
        if (! is_string($v) || ! in_array($v, Languages::enabledCodes(true), true)) {
            throw ApiError::badRequest('Unknown language');
        }

        return $v;
    }

    /** A filter with several values, sent comma-separated (?categoryId=a,b). */
    private static function many(Request $request, string $key, ?array $allowed = null): array
    {
        $raw = (string) $request->query($key, '');
        $vals = array_values(array_filter(explode(',', $raw), 'strlen'));
        foreach ($vals as $v) {
            if ($allowed ? ! in_array($v, $allowed, true) : ! Str::isUuid($v)) {
                throw ValidationException::withMessages([$key => 'Invalid value']);
            }
        }

        return $vals;
    }

    /** Language-neutral fields (manufacturer, category, flags). */
    private const CORE = [
        'manufacturerId' => 'manufacturer_id', 'categoryId' => 'category_id', 'modelNumber' => 'model_number', 'sku' => 'sku', 'availability' => 'availability',
        'isCatalogueListed' => 'is_catalogue_listed', 'saleEnabled' => 'sale_enabled', 'rentalEnabled' => 'rental_enabled', 'maintenanceEnabled' => 'maintenance_enabled',
        'isFeatured' => 'is_featured', 'isActive' => 'is_active',
    ];

    public function index(Request $request): JsonResponse
    {
        $p = Http::pagination($request);
        $f = [
            'categoryId' => self::many($request, 'categoryId'),
            'manufacturerId' => self::many($request, 'manufacturerId'),
            'active' => self::many($request, 'active', ['1', '0']),
            'listing' => self::many($request, 'listing', ['catalogue', 'service']),
        ];
        // Each dropdown's counts apply every other filter, so the numbers show what picking that option would add.
        $without = function (?string $skip = null) use ($f, $p) {
            $q = Product::query();
            if ($skip !== 'category' && $f['categoryId']) {
                $q->whereIn('category_id', $f['categoryId']);
            }
            if ($skip !== 'manufacturer' && $f['manufacturerId']) {
                $q->whereIn('manufacturer_id', $f['manufacturerId']);
            }
            if ($skip !== 'active' && count($f['active']) === 1) {
                $q->where('is_active', $f['active'][0] === '1');
            }
            if ($skip !== 'listing' && count($f['listing']) === 1) {
                $q->where('is_catalogue_listed', $f['listing'][0] === 'catalogue');
            }
            if ($p['q']) {
                $s = "%{$p['q']}%";
                $q->where(fn ($w) => $w->where('model_number', 'like', $s)->orWhere('sku', 'like', $s)
                    ->orWhereHas('translations', fn ($t) => $t->where('name', 'like', $s))
                    ->orWhereHas('manufacturer', fn ($m) => $m->where('name', 'like', $s)));
            }

            return $q;
        };
        $group = fn (string $skip, string $col) => $without($skip)->selectRaw("{$col} k, count(*) n")->groupBy($col)->pluck('n', 'k')->map(fn ($n) => (int) $n)->all();
        $byActive = $group('active', 'is_active');
        $byListing = $group('listing', 'is_catalogue_listed');
        $facets = [
            'categoryId' => (object) $group('category', 'category_id'),
            'manufacturerId' => (object) $group('manufacturer', 'manufacturer_id'),
            'active' => (object) collect($byActive)->mapWithKeys(fn ($n, $k) => [$k ? '1' : '0' => $n])->all(),
            'listing' => (object) collect($byListing)->mapWithKeys(fn ($n, $k) => [$k ? 'catalogue' : 'service' => $n])->all(),
        ];
        $total = $without()->count();
        $rows = $without();
        Http::sort($rows, $p['sort'], [
            'name' => "(SELECT t.name FROM product_translations t WHERE t.product_id = products.id ORDER BY t.locale = 'nl' DESC, t.locale LIMIT 1)",
            'category' => "(SELECT ct.name FROM category_translations ct WHERE ct.category_id = products.category_id ORDER BY ct.locale = 'nl' DESC, ct.locale LIMIT 1)",
            'availability' => 'availability', 'offered' => '(sale_enabled * 2 + rental_enabled)', 'status' => 'is_active',
        ]);
        $rows = $rows->orderBy('created_at')->skip(($p['page'] - 1) * $p['pageSize'])->take($p['pageSize'])
            ->with(['manufacturer', 'category.translations', 'translations', 'images' => fn ($q) => $q->where('is_primary', true)])
            ->withCount(['documents', 'inventoryUnits'])->get();
        $locales = Languages::enabledCodes();
        $media = Media::whereIn('id', $rows->flatMap(fn ($r) => $r->images->pluck('media_id')))->get()->keyBy('id');

        return response()->json(array_merge(Http::paged($rows->map(function ($p) use ($media, $locales) {
            $img = $p->images->first() ? $media->get($p->images->first()->media_id) : null;
            $tr = [];
            foreach ($locales as $l) {
                $t = $p->translations->firstWhere('locale', $l);
                $tr[$l] = $t ? ['name' => $t->name] : null;
            }

            return [
                'id' => $p->id, 'manufacturer' => $p->manufacturer->name, 'category' => $p->category->translations->firstWhere('locale', 'nl')?->name ?? '',
                'modelNumber' => $p->model_number, 'sku' => $p->sku, 'availability' => $p->availability, 'saleEnabled' => $p->sale_enabled, 'rentalEnabled' => $p->rental_enabled,
                'isFeatured' => $p->is_featured, 'isCatalogueListed' => $p->is_catalogue_listed, 'isActive' => $p->is_active,
                'documents' => $p->documents_count, 'units' => $p->inventory_units_count,
                'image' => $img ? Catalogue::mediaUrls($img, 'nl')['small'] : null,
                'translations' => (object) $tr,
            ];
        })->all(), $total, $p['page'], $p['pageSize']), ['locales' => $locales, 'facets' => $facets]));
    }

    public function store(Request $request): JsonResponse
    {
        $b = $request->validate(['manufacturerId' => ['required', 'uuid'], 'categoryId' => ['required', 'uuid'], 'locale' => ['required', 'string'], 'name' => ['required', 'string', 'max:160']]);
        $locale = self::localeParam($b['locale']);
        $name = trim($b['name']);
        $slug = Slugs::free($name, fn ($s) => ProductTranslation::where('locale', $locale)->where('slug', $s)->exists());
        $p = DB::transaction(function () use ($b, $locale, $name, $slug, $request) {
            $p = Product::create(['manufacturer_id' => $b['manufacturerId'], 'category_id' => $b['categoryId']]);
            ProductTranslation::create(['product_id' => $p->id, 'locale' => $locale, 'name' => $name, 'slug' => $slug, 'seo' => (object) [], 'updated_by' => Actor::id($request)]);

            return $p;
        });
        Audit::log($request, 'product.create', 'product', $p->id, ['manufacturerId' => $b['manufacturerId'], 'categoryId' => $b['categoryId'], 'locale' => $locale, 'name' => $name]);

        return response()->json(['id' => $p->id], 201);
    }

    /** Completeness of a translation: name, short description, primary image. */
    private static function completeness(?ProductTranslation $t, bool $hasImage): array
    {
        if (! $t) {
            return ['percent' => 0, 'missing' => ['translation']];
        }
        $missing = array_keys(array_filter(['name' => ! $t->name, 'shortDescription' => ! $t->short_description, 'image' => ! $hasImage]));

        return ['percent' => (int) round((3 - count($missing)) / 3 * 100), 'missing' => $missing];
    }

    public function show(string $id): JsonResponse
    {
        Http::uuid($id);
        $p = Product::with([
            'translations', 'images' => fn ($q) => $q->orderBy('sort_order'),
            'documents' => fn ($q) => $q->orderBy('sort_order'), 'documents.document.versions' => fn ($q) => $q->orderByDesc('version'), 'documents.document.versions.media',
            'attributes', 'relatedFrom.to.translations', 'relatedFrom.to.manufacturer',
        ])->find($id) ?? throw ApiError::notFound('Product');
        $media = Media::whereIn('id', $p->images->pluck('media_id'))->get()->keyBy('id');
        $hasImage = $p->images->isNotEmpty();
        $out = $p->toApi(['translations', 'images', 'documents', 'attributes', 'relatedFrom']);

        return response()->json(array_merge($out, [
            'locales' => Languages::enabledCodes(),
            'images' => $p->images->map(fn ($i) => array_merge(['mediaId' => $i->media_id, 'isPrimary' => $i->is_primary], $media->has($i->media_id) ? Catalogue::mediaUrls($media->get($i->media_id), 'nl') : [], ['altText' => $media->get($i->media_id)?->alt_text ?? (object) []]))->values()->all(),
            'documents' => $p->documents->map(fn ($d) => ['documentId' => $d->document_id, 'type' => $d->document->type, 'title' => $d->document->title, 'locale' => $d->document->locale, 'status' => $d->document->status, 'file' => Catalogue::currentFile($d->document), 'versions' => $d->document->versions->count()])->values()->all(),
            'attributes' => $p->attributes->map(fn ($a) => array_merge($a->toApi(), ['valueNumber' => $a->value_number === null ? null : (0 + $a->value_number)]))->values()->all(),
            'relatedFrom' => $p->relatedFrom->map(fn ($r) => $r->toApi())->values()->all(),
            'related' => $p->relatedFrom->map(fn ($r) => ['productId' => $r->to_id, 'type' => $r->type, 'name' => $r->to->translations->firstWhere('locale', 'nl')?->name ?? $r->to->translations->first()?->name ?? '', 'manufacturer' => $r->to->manufacturer->name])->values()->all(),
            'translations' => (object) $p->translations->mapWithKeys(fn ($t) => [$t->locale => array_merge($t->toApi(), [
                'isLive' => $p->is_active && $p->is_catalogue_listed, 'path' => Catalogue::productPath($t->locale, $t->slug), 'completeness' => self::completeness($t, $hasImage),
            ])])->all(),
        ]));
    }

    /** Language-neutral fields. */
    public function update(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate([
            'manufacturerId' => ['required', 'uuid'], 'categoryId' => ['required', 'uuid'],
            'modelNumber' => ['sometimes', 'nullable', 'string', 'max:80'], 'sku' => ['sometimes', 'nullable', 'string', 'max:60'],
            'availability' => ['required', Rule::in(Catalogue::AVAILABILITY)],
            'isCatalogueListed' => ['required', 'boolean'], 'saleEnabled' => ['required', 'boolean'], 'rentalEnabled' => ['required', 'boolean'],
            'maintenanceEnabled' => ['required', 'boolean'], 'isFeatured' => ['required', 'boolean'], 'isActive' => ['required', 'boolean'],
        ]);
        $before = Product::find($id) ?? throw ApiError::notFound('Product');
        $after = [];
        foreach (self::CORE as $json => $col) {
            $v = $b[$json] ?? null;
            if (in_array($json, ['modelNumber', 'sku'], true)) {
                $v = $v === null ? null : trim($v);
                if ($json === 'sku') {
                    $v = $v ?: null;
                }
            }
            $after[$json] = $v;
        }
        $beforeApi = $before->toApi();
        $before->forceFill(collect(self::CORE)->mapWithKeys(fn ($col, $json) => [$col => $after[$json]])->all())->save();
        Audit::log($request, 'product.update', 'product', $id, ['before' => $beforeApi, 'after' => $after]);

        return response()->json(['ok' => true]);
    }

    public function translation(Request $request, string $id, string $locale): JsonResponse
    {
        Http::uuid($id);
        $locale = self::localeParam($locale);
        $b = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:160', 'regex:'.Text::FLAT_SLUG_PATTERN],
            'shortDescription' => ['sometimes', 'nullable', 'string', 'max:300'],
            'fullDescription' => ['sometimes', 'nullable', 'string', 'max:50000'],
            'keyFeatures' => ['sometimes', 'array', 'max:20'], 'keyFeatures.*' => ['string', 'min:1', 'max:200'],
            'intendedUse' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'safetyInfo' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'warrantyInfo' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'seo' => ['sometimes', 'array'], 'seo.title' => ['sometimes', 'nullable', 'string', 'max:70'], 'seo.description' => ['sometimes', 'nullable', 'string', 'max:170'],
            'seo.robots' => ['sometimes', Rule::in(['index,follow', 'noindex,follow', 'noindex,nofollow'])],
        ], ['slug.regex' => 'Use lower-case letters, numbers and hyphens']);
        $t = fn ($k) => trim((string) ($b[$k] ?? ''));
        $existing = ProductTranslation::where('product_id', $id)->where('locale', $locale)->first();
        $slug = $t('slug');
        if ($slug === '') {
            $slug = $existing?->slug ?? Slugs::free($t('name'), fn ($s) => ProductTranslation::where('locale', $locale)->where('slug', $s)->where('product_id', '<>', $id)->exists());
        }
        $clash = ProductTranslation::where('locale', $locale)->where('slug', $slug)->first();
        if ($clash && $clash->product_id !== $id) {
            throw ApiError::conflict('The address '.Catalogue::productPath($locale, $slug).' is already used by another product');
        }
        $data = [
            'name' => $t('name'), 'slug' => $slug, 'short_description' => $t('shortDescription') ?: null,
            'full_description' => ($b['fullDescription'] ?? '') !== '' ? Sanitize::richText((string) $b['fullDescription']) : null,
            'key_features' => array_values(array_map('trim', $b['keyFeatures'] ?? [])),
            'intended_use' => $t('intendedUse') ?: null, 'safety_info' => $t('safetyInfo') ?: null, 'warranty_info' => $t('warrantyInfo') ?: null,
            'seo' => ['title' => trim((string) ($b['seo']['title'] ?? '')), 'description' => trim((string) ($b['seo']['description'] ?? '')), 'robots' => $b['seo']['robots'] ?? 'index,follow'],
            'updated_by' => Actor::id($request),
        ];
        $row = $existing ? tap($existing)->forceFill($data)->save() : ProductTranslation::create(array_merge($data, ['product_id' => $id, 'locale' => $locale]));
        $row = $existing ?? $row;
        Audit::log($request, $existing ? 'product_translation.update' : 'product_translation.create', 'product_translation', $row->id, ['locale' => $locale, 'name' => $data['name'], 'slug' => $slug]);

        return response()->json(['ok' => true]);
    }

    public function images(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['images' => ['present', 'array', 'max:30'], 'images.*.mediaId' => ['required', 'uuid'], 'images.*.isPrimary' => ['required', 'boolean']]);
        $images = $b['images'];
        $ids = array_column($images, 'mediaId');
        $found = Media::whereIn('id', $ids)->whereNull('deleted_at')->where('mime_type', 'like', 'image/%')->where('visibility', 'PUBLIC')->count();
        if ($found !== count(array_unique($ids))) {
            throw ApiError::badRequest('Every image must be a public image from the media library');
        }
        if ($images && count(array_filter($images, fn ($i) => $i['isPrimary'])) !== 1) {
            throw ApiError::badRequest('Choose exactly one main image');
        }
        DB::transaction(function () use ($id, $images) {
            ProductImage::where('product_id', $id)->delete();
            foreach ($images as $n => $i) {
                ProductImage::create(['product_id' => $id, 'media_id' => $i['mediaId'], 'is_primary' => (bool) $i['isPrimary'], 'sort_order' => $n]);
            }
        });
        Audit::log($request, 'product.images', 'product', $id, ['images' => $images]);

        return response()->json(['ok' => true]);
    }

    public function documents(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['documentIds' => ['present', 'array', 'max:30'], 'documentIds.*' => ['uuid']]);
        $docIds = $b['documentIds'];
        if (Document::whereIn('id', $docIds)->count() !== count(array_unique($docIds))) {
            throw ApiError::badRequest('Unknown document');
        }
        DB::transaction(function () use ($id, $docIds) {
            ProductDocument::where('product_id', $id)->delete();
            foreach ($docIds as $n => $d) {
                ProductDocument::create(['product_id' => $id, 'document_id' => $d, 'sort_order' => $n]);
            }
        });
        Audit::log($request, 'product.documents', 'product', $id, ['documentIds' => $docIds]);

        return response()->json(['ok' => true]);
    }

    /** Specifications: every value that is set is shown on the website. */
    public function specs(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['specs' => ['present', 'array', 'max:80'], 'specs.*.attributeId' => ['required', 'uuid'], 'specs.*.value' => ['present']]);
        $attrs = ProductAttribute::all()->keyBy('id');
        $rows = [];
        foreach ($b['specs'] as $s) {
            $a = $attrs->get($s['attributeId']) ?? throw ApiError::badRequest('Unknown specification');
            $v = $s['value'];
            if (! is_string($v) && ! is_int($v) && ! is_float($v) && ! is_bool($v)) {
                throw ValidationException::withMessages(['specs' => 'Invalid value']);
            }
            $base = ['product_id' => $id, 'attribute_id' => $a->id];
            if ($a->data_type === 'NUMBER') {
                $n = is_int($v) || is_float($v) ? $v : str_replace(',', '.', trim((string) $v));
                if (! is_numeric($n)) {
                    throw ApiError::badRequest("\"{$a->key}\" must be a number");
                }
                $rows[] = $base + ['value_number' => $n];
            } elseif ($a->data_type === 'BOOLEAN') {
                $rows[] = $base + ['value_bool' => $v === true || $v === 'true'];
            } else {
                $rows[] = $base + ['value_text' => is_string($v) ? trim($v) : (is_bool($v) ? ($v ? 'true' : 'false') : (string) $v)];
            }
        }
        DB::transaction(function () use ($id, $rows) {
            ProductAttributeValue::where('product_id', $id)->delete();
            foreach ($rows as $r) {
                ProductAttributeValue::create($r);
            }
        });
        Audit::log($request, 'product.specs', 'product', $id, ['count' => count($rows)]);

        return response()->json(['ok' => true]);
    }

    public function related(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['related' => ['present', 'array', 'max:30'], 'related.*.productId' => ['required', 'uuid'], 'related.*.type' => ['required', Rule::in(Catalogue::RELATION_TYPES)]]);
        if (collect($b['related'])->contains('productId', $id)) {
            throw ApiError::badRequest('A product cannot be related to itself');
        }
        DB::transaction(function () use ($id, $b) {
            ProductRelationship::where('from_id', $id)->delete();
            $seen = [];
            foreach ($b['related'] as $r) {
                if (isset($seen[$r['productId'].$r['type']])) {
                    continue;
                }
                $seen[$r['productId'].$r['type']] = true;
                ProductRelationship::create(['from_id' => $id, 'to_id' => $r['productId'], 'type' => $r['type']]);
            }
        });
        Audit::log($request, 'product.related', 'product', $id, ['related' => $b['related']]);

        return response()->json(['ok' => true]);
    }

    /** Activate or deactivate products. */
    public function bulk(Request $request): JsonResponse
    {
        $b = $request->validate(['action' => ['required', Rule::in(['active'])], 'ids' => ['required', 'array', 'min:1', 'max:200'], 'ids.*' => ['uuid'], 'value' => ['required', 'boolean']]);
        Actor::require($request, 'products.manage');
        $n = Product::whereIn('id', $b['ids'])->update(['is_active' => (bool) $b['value']]);
        Audit::log($request, 'product.bulk_active', 'product', 'bulk', ['ids' => $b['ids'], 'value' => (bool) $b['value'], 'updated' => $n]);

        return response()->json(['updated' => $n, 'skipped' => count($b['ids']) - $n]);
    }

    private const CSV_COLUMNS = ['sku', 'manufacturer', 'category_slug_nl', 'model_number', 'availability', 'sale_enabled', 'rental_enabled',
        'maintenance_enabled', 'catalogue_listed', 'name_nl', 'slug_nl', 'short_description_nl', 'name_en', 'slug_en', 'short_description_en'];

    /** CSV import: a dry run shows the plan; a real run creates or updates products. */
    public function import(Request $request): JsonResponse
    {
        $b = $request->validate(['csv' => ['required', 'string', 'max:2000000'], 'dryRun' => ['sometimes', 'boolean']]);
        $dryRun = (bool) ($b['dryRun'] ?? true);
        $rows = Csv::rows($b['csv']);
        if (! $rows) {
            throw ApiError::badRequest('The file contains no rows');
        }
        $missing = array_values(array_diff(self::CSV_COLUMNS, array_keys($rows[0])));
        if ($missing) {
            throw ApiError::badRequest('Missing columns: '.implode(', ', $missing));
        }
        $manufacturers = Manufacturer::all();
        $categories = CategoryTranslation::where('locale', 'nl')->get();
        $bool = fn (string $v) => (bool) preg_match('/^(true|1|yes|ja)$/i', trim($v));
        $plan = [];
        $ops = [];
        foreach ($rows as $i => $r) {
            $rowNo = $i + 2;
            $sku = trim($r['sku'] ?? '');
            $m = $manufacturers->first(fn ($x) => mb_strtolower($x->name) === mb_strtolower(trim($r['manufacturer'] ?? '')));
            $c = $categories->firstWhere('slug', trim($r['category_slug_nl'] ?? ''));
            $availability = trim($r['availability'] ?? '');
            $err = match (true) {
                $sku === '' => 'SKU is required',
                ! $m => "Unknown manufacturer \"{$r['manufacturer']}\"",
                ! $c => "Unknown category \"{$r['category_slug_nl']}\"",
                ! in_array($availability, Catalogue::AVAILABILITY, true) => "Invalid availability \"{$r['availability']}\"",
                ! ($r['name_nl'] ?? '') || ! ($r['slug_nl'] ?? '') => 'name_nl and slug_nl are required',
                default => null,
            };
            if ($err) {
                $plan[] = ['row' => $rowNo, 'sku' => $sku, 'action' => 'error', 'error' => $err];

                continue;
            }
            $existing = Product::where('sku', $sku)->first();
            $plan[] = ['row' => $rowNo, 'sku' => $sku, 'action' => $existing ? 'update' : 'create'];
            $core = [
                'manufacturer_id' => $m->id, 'category_id' => $c->category_id, 'model_number' => ($r['model_number'] ?? '') ?: null, 'availability' => $availability,
                'sale_enabled' => $bool($r['sale_enabled'] ?? ''), 'rental_enabled' => $bool($r['rental_enabled'] ?? ''), 'maintenance_enabled' => $bool($r['maintenance_enabled'] ?? ''),
                'is_catalogue_listed' => $bool($r['catalogue_listed'] ?? 'true'),
            ];
            $trs = [];
            foreach (['nl', 'en'] as $l) {
                if (($r["name_{$l}"] ?? '') && ($r["slug_{$l}"] ?? '')) {
                    $trs[] = ['locale' => $l, 'name' => $r["name_{$l}"], 'slug' => $r["slug_{$l}"], 'short_description' => ($r["short_description_{$l}"] ?? '') ?: null];
                }
            }
            $ops[] = fn () => DB::transaction(function () use ($existing, $core, $sku, $trs) {
                $p = $existing ? tap($existing)->forceFill($core)->save() : Product::create($core + ['sku' => $sku, 'is_active' => false]);
                $p = $existing ?? $p;
                foreach ($trs as $t) {
                    $cur = ProductTranslation::where('product_id', $p->id)->where('locale', $t['locale'])->first();
                    // Imports never change live content silently: texts of active products are left untouched.
                    if ($p->is_active && $cur) {
                        continue;
                    }
                    $cur ? $cur->forceFill(['name' => $t['name'], 'slug' => $t['slug'], 'short_description' => $t['short_description']])->save()
                        : ProductTranslation::create(['product_id' => $p->id, 'locale' => $t['locale'], 'name' => $t['name'], 'slug' => $t['slug'], 'short_description' => $t['short_description'], 'seo' => (object) []]);
                }
            });
        }
        $summary = ['create' => count(array_filter($plan, fn ($x) => $x['action'] === 'create')), 'update' => count(array_filter($plan, fn ($x) => $x['action'] === 'update')), 'errors' => count(array_filter($plan, fn ($x) => $x['action'] === 'error'))];
        if (! $dryRun) {
            if ($summary['errors']) {
                throw ApiError::badRequest("Fix the {$summary['errors']} row(s) with errors before importing", $plan);
            }
            foreach ($ops as $op) {
                $op();
            }
            Audit::log($request, 'product.import', 'product', '*', ['created' => $summary['create'], 'updated' => $summary['update']]);
        }

        return response()->json(['dryRun' => $dryRun, 'plan' => $plan, 'summary' => $summary]);
    }
}

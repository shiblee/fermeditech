<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\CategoryTranslation;
use App\Models\Manufacturer;
use App\Models\Model;
use App\Models\ProductAttribute;
use App\Services\Catalogue;
use App\Services\Languages;
use App\Services\Manufacturers;
use App\Support\Audit;
use App\Support\Http;
use App\Support\Password;
use App\Support\Slugs;
use App\Support\Text;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Admin: categories, manufacturers (partners, with sign-in) and specification definitions (taxonomy.routes.ts). */
class TaxonomyController extends Controller
{
    /* ───── Categories ───── */

    public function categories(): JsonResponse
    {
        $rows = Category::with('translations')->withCount('products')->get();
        $items = $rows->map(fn ($c) => [
            'id' => $c->id, 'isActive' => $c->is_active, 'productCount' => $c->products_count,
            'translations' => (object) $c->translations->mapWithKeys(fn ($t) => [$t->locale => ['name' => $t->name, 'slug' => $t->slug, 'seo' => array_merge(['title' => '', 'description' => ''], (array) ($t->seo ?? []))]])->all(),
        ])->sort(fn ($x, $y) => Text::compare(((array) $x['translations'])['nl']['name'] ?? '', ((array) $y['translations'])['nl']['name'] ?? '', 'nl'))->values()->all();

        return response()->json(['locales' => Languages::enabledCodes(), 'items' => $items]);
    }

    private static function categoryInput(Request $request): array
    {
        $b = $request->validate([
            'isActive' => ['sometimes', 'boolean'],
            'translations' => ['present', 'array'],
            'translations.*.name' => ['required', 'string', 'min:1', 'max:120'],
            'translations.*.slug' => ['sometimes', 'nullable', 'string', 'max:120', 'regex:'.Text::FLAT_SLUG_PATTERN],
            'translations.*.seo' => ['sometimes', 'array'], 'translations.*.seo.title' => ['sometimes', 'nullable', 'string', 'max:70'], 'translations.*.seo.description' => ['sometimes', 'nullable', 'string', 'max:170'],
        ], ['translations.*.slug.regex' => 'Use lower-case letters, numbers and hyphens']);
        $trs = [];
        foreach ($b['translations'] as $locale => $t) {
            $trs[(string) $locale] = ['name' => trim($t['name']), 'slug' => trim((string) ($t['slug'] ?? '')), 'seo' => ['title' => trim((string) ($t['seo']['title'] ?? '')), 'description' => trim((string) ($t['seo']['description'] ?? ''))]];
        }

        return ['isActive' => (bool) ($b['isActive'] ?? true), 'translations' => $trs];
    }

    private static function saveCategory(?string $id, array $input): Category
    {
        $locales = Languages::enabledCodes(true);
        if (! $input['translations']) {
            throw ApiError::badRequest('Enter at least one language');
        }
        foreach (array_keys($input['translations']) as $l) {
            if (! in_array($l, $locales, true)) {
                throw ApiError::badRequest("Unknown language {$l}");
            }
        }

        return DB::transaction(function () use ($id, $input) {
            $c = $id ? tap(Category::findOrFail($id))->forceFill(['is_active' => $input['isActive']])->save() : Category::create(['is_active' => $input['isActive']]);
            $c = $id ? Category::findOrFail($id) : $c;
            foreach ($input['translations'] as $locale => $t) {
                $current = CategoryTranslation::where('category_id', $c->id)->where('locale', $locale)->first();
                if ($t['slug'] === '') {
                    $t['slug'] = $current?->slug ?? Slugs::free($t['name'], fn ($s) => CategoryTranslation::where('locale', $locale)->where('slug', $s)->where('category_id', '<>', $c->id)->exists());
                }
                $current ? $current->forceFill(['name' => $t['name'], 'slug' => $t['slug'], 'seo' => $t['seo']])->save()
                    : CategoryTranslation::create(['category_id' => $c->id, 'locale' => $locale, 'name' => $t['name'], 'slug' => $t['slug'], 'seo' => $t['seo']]);
            }

            return $c;
        });
    }

    public function storeCategory(Request $request): JsonResponse
    {
        $input = self::categoryInput($request);
        $c = self::saveCategory(null, $input);
        Audit::log($request, 'category.create', 'category', $c->id, $input);

        return response()->json(['id' => $c->id], 201);
    }

    public function updateCategory(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $input = self::categoryInput($request);
        if (! Category::whereKey($id)->exists()) {
            throw ApiError::notFound('Category');
        }
        self::saveCategory($id, $input);
        Audit::log($request, 'category.update', 'category', $id, $input);

        return response()->json(['ok' => true]);
    }

    /* ───── Manufacturers ───── */

    private static function manufacturerInput(Request $request): array
    {
        $b = $request->validate([
            'name' => ['required', 'string', 'min:1', 'max:120'],
            'isActive' => ['sometimes', 'boolean'],
            'logoId' => ['sometimes', 'nullable', 'uuid'],
            'showLogo' => ['sometimes', 'boolean'],
            'loginEmail' => ['sometimes', 'nullable', 'string', 'max:200', function ($a, $v, $fail) {
                if ($v !== null && $v !== '' && ! filter_var($v, FILTER_VALIDATE_EMAIL)) {
                    $fail('Enter a valid e-mail address');
                }
            }],
            'password' => ['sometimes', 'nullable', 'string', 'max:200', function ($a, $v, $fail) {
                if ($v !== null && $v !== '' && ($p = Password::problem($v))) {
                    $fail($p);
                }
            }],
            'canSignIn' => ['sometimes', 'boolean'],
        ]);
        $input = [
            'name' => trim($b['name']), 'isActive' => (bool) ($b['isActive'] ?? true), 'logoId' => $b['logoId'] ?? null, 'showLogo' => (bool) ($b['showLogo'] ?? false),
            'loginEmail' => trim((string) ($b['loginEmail'] ?? '')), 'password' => (string) ($b['password'] ?? ''), 'canSignIn' => (bool) ($b['canSignIn'] ?? true),
        ];
        if ($input['logoId']) {
            Manufacturers::assertLogo($input['logoId']);
        }
        if ($input['showLogo'] && ! $input['logoId']) {
            throw new ApiError(400, 'VALIDATION_ERROR', 'Upload a logo to show it on the website', [['path' => 'logoId', 'message' => 'Upload a logo to show it on the website']]);
        }

        return $input;
    }

    private static function manufacturerData(array $i): array
    {
        return ['name' => $i['name'], 'slug' => Text::slugify($i['name']), 'is_active' => $i['isActive'], 'logo_id' => $i['logoId'], 'show_logo' => $i['showLogo']];
    }

    /** Never the password: only whether one was set. */
    private static function auditData(array $i): array
    {
        $out = $i;
        unset($out['password']);

        return $out + ['passwordChanged' => $i['password'] !== ''];
    }

    public function manufacturers(): JsonResponse
    {
        $rows = Manufacturer::orderBy('name')->withCount('products')->with('user')->get();
        $logos = Manufacturers::logos($rows);

        return response()->json(['items' => $rows->map(fn ($m) => [
            'id' => $m->id, 'name' => $m->name, 'isActive' => $m->is_active, 'productCount' => $m->products_count,
            'logoId' => $m->logo_id, 'logo' => isset($logos[$m->id]) ? ['small' => $logos[$m->id]['small']] : null, 'showLogo' => $m->show_logo,
            'account' => $m->user ? ['email' => $m->user->email, 'canSignIn' => $m->user->is_active, 'lastLoginAt' => Model::iso($m->user->last_login_at)] : null,
        ])->values()->all()]);
    }

    public function storeManufacturer(Request $request): JsonResponse
    {
        $input = self::manufacturerInput($request);
        $m = DB::transaction(function () use ($input) {
            $m = Manufacturer::create(self::manufacturerData($input));
            Manufacturers::saveAccount($m->id, $input['loginEmail'], $input['password'], $input['canSignIn'], $input['name']);

            return $m;
        });
        Audit::log($request, 'manufacturer.create', 'manufacturer', $m->id, self::auditData($input));

        return response()->json(['id' => $m->id], 201);
    }

    public function updateManufacturer(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $input = self::manufacturerInput($request);
        $m = Manufacturer::find($id) ?? throw ApiError::notFound('Manufacturer');
        DB::transaction(function () use ($m, $input) {
            $m->forceFill(self::manufacturerData($input))->save();
            Manufacturers::saveAccount($m->id, $input['loginEmail'], $input['password'], $input['canSignIn'], $input['name']);
        });
        Audit::log($request, 'manufacturer.update', 'manufacturer', $id, self::auditData($input));

        return response()->json(['ok' => true]);
    }

    /* ───── Specifications (attributes) ───── */

    private static function attributeInput(Request $request): array
    {
        $b = $request->validate([
            'dataType' => ['required', Rule::in(['NUMBER', 'TEXT', 'BOOLEAN'])],
            'unit' => ['sometimes', 'nullable', 'string', 'max:12'],
            'group' => ['required', Rule::in(['general', 'dimensions', 'power', 'oxygen', 'battery', 'compliance'])],
            'isFilterable' => ['sometimes', 'boolean'],
            'labels' => ['required', 'array'], 'labels.*' => ['nullable', 'string', 'max:80'],
        ]);
        $labels = array_map(fn ($v) => trim((string) $v), $b['labels']);
        if (! array_filter($labels)) {
            throw \Illuminate\Validation\ValidationException::withMessages(['labels' => 'Enter a label']);
        }

        return ['data_type' => $b['dataType'], 'unit' => trim((string) ($b['unit'] ?? '')) ?: null, 'group' => $b['group'], 'is_filterable' => (bool) ($b['isFilterable'] ?? false), 'labels' => $labels];
    }

    private static function auditAttr(array $d): array
    {
        return ['dataType' => $d['data_type'], 'unit' => $d['unit'], 'group' => $d['group'], 'isFilterable' => $d['is_filterable'], 'labels' => $d['labels']];
    }

    /** A unique internal key such as "battery_capacity", made from a label. */
    private static function attributeKey(string $label): string
    {
        $root = substr(preg_replace('/^([^a-z])/', 'spec_$1', str_replace('-', '_', Text::slugify($label))) ?: 'spec', 0, 36);
        $key = $root;
        for ($n = 2; ProductAttribute::where('key', $key)->exists(); $n++) {
            $key = "{$root}_{$n}";
        }

        return $key;
    }

    public function attributes(): JsonResponse
    {
        $rows = ProductAttribute::withCount('values')->get()->sort(Catalogue::byGroupAndLabel('en'))->values();

        return response()->json(['items' => $rows->map(fn ($a) => array_merge($a->toApi(['key']), ['usage' => $a->values_count]))->all()]);
    }

    public function storeAttribute(Request $request): JsonResponse
    {
        $d = self::attributeInput($request);
        // The key is internal: made once from the English (or first) label and never changed.
        $en = $d['labels']['en'] ?? '';
        $key = self::attributeKey($en !== '' ? $en : collect($d['labels'])->first(fn ($v) => $v !== ''));
        $a = ProductAttribute::create($d + ['key' => $key]);
        Audit::log($request, 'attribute.create', 'attribute', $a->id, self::auditAttr($d));

        return response()->json(['id' => $a->id], 201);
    }

    public function updateAttribute(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $d = self::attributeInput($request);
        $cur = ProductAttribute::withCount('values')->find($id) ?? throw ApiError::notFound('Specification');
        if ($cur->values_count && $cur->data_type !== $d['data_type']) {
            throw ApiError::conflict('The type cannot change while products use this specification');
        }
        $cur->forceFill($d)->save();
        Audit::log($request, 'attribute.update', 'attribute', $id, self::auditAttr($d));

        return response()->json(['ok' => true]);
    }
}

<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Language;
use App\Models\Menu;
use App\Models\MenuItem;
use App\Models\MenuItemTranslation;
use App\Models\Page;
use App\Models\Setting;
use App\Models\SettingTranslation;
use App\Models\TranslationString;
use App\Services\Languages;
use App\Services\Settings;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\Text;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

/** Admin: menus, site settings, languages and interface texts (menus/settings/languages/translations routes). */
class SiteController extends Controller
{
    /* ───── Menus ───── */

    public function menus(): JsonResponse
    {
        $menus = Menu::orderBy('key')->with(['items' => fn ($q) => $q->orderBy('sort_order'), 'items.translations'])->get();
        $pages = Page::whereNull('deleted_at')->with('translations')->get();
        $categories = Category::with('translations')->get();

        return response()->json([
            'locales' => Languages::enabledCodes(),
            'categories' => $categories->map(fn ($c) => ['id' => $c->id, 'translations' => $c->translations->map(fn ($t) => ['locale' => $t->locale, 'name' => $t->name])->values()->all()])->values()->all(),
            'routeKeys' => array_keys(Text::ROUTE_SEGMENTS),
            'pages' => $pages->map(fn ($p) => ['id' => $p->id, 'systemKey' => $p->system_key, 'translations' => $p->translations->map(fn ($t) => ['locale' => $t->locale, 'title' => $t->title, 'slug' => $t->slug, 'status' => $t->status])->values()->all()])->values()->all(),
            'menus' => $menus->map(fn ($m) => ['key' => $m->key, 'name' => $m->name, 'items' => $m->items->map(fn ($i) => [
                'id' => $i->id, 'parentId' => $i->parent_id, 'linkType' => $i->link_type, 'pageId' => $i->page_id, 'routeKey' => $i->route_key,
                'categoryId' => $i->category_id, 'isVisible' => $i->is_visible,
                'translations' => (object) $i->translations->mapWithKeys(fn ($t) => [$t->locale => ['label' => $t->label, 'url' => $t->url ?? '', 'isVisible' => $t->is_visible]])->all(),
            ])->values()->all()])->values()->all(),
        ]);
    }

    /** Normalises and validates a menu tree (at most 2 levels). */
    private static function menuItems(mixed $list, int $depth, array $ctx): array
    {
        if (! is_array($list) || count($list) > 30) {
            throw \Illuminate\Validation\ValidationException::withMessages(['items' => 'Invalid menu']);
        }
        if ($depth > 2 && $list) {
            throw ApiError::badRequest('Menus support at most 2 levels');
        }
        $out = [];
        foreach ($list as $i) {
            $v = Validator::make((array) $i, [
                'linkType' => ['required', Rule::in(['PAGE', 'ROUTE', 'CATEGORY', 'EXTERNAL', 'NONE'])],
                'categoryId' => ['sometimes', 'nullable', 'uuid'], 'pageId' => ['sometimes', 'nullable', 'uuid'], 'routeKey' => ['sometimes', 'nullable', 'string'],
                'isVisible' => ['sometimes', 'boolean'], 'translations' => ['present', 'array'],
                'translations.*.label' => ['present', 'nullable', 'string', 'max:60'], 'translations.*.url' => ['sometimes', 'nullable', 'string', 'max:500'], 'translations.*.isVisible' => ['sometimes', 'boolean'],
                'children' => ['sometimes', 'array'],
            ])->validate();
            $item = ['linkType' => $v['linkType'], 'categoryId' => $v['categoryId'] ?? null, 'pageId' => $v['pageId'] ?? null, 'routeKey' => $v['routeKey'] ?? null, 'isVisible' => (bool) ($v['isVisible'] ?? true), 'translations' => [], 'children' => []];
            if ($item['linkType'] === 'PAGE' && (! $item['pageId'] || ! isset($ctx['pages'][$item['pageId']]))) {
                throw ApiError::badRequest('A menu item points to a page that does not exist');
            }
            if ($item['linkType'] === 'ROUTE' && (! $item['routeKey'] || ! isset(Text::ROUTE_SEGMENTS[$item['routeKey']]))) {
                throw ApiError::badRequest('Unknown route');
            }
            if ($item['linkType'] === 'CATEGORY' && (! $item['categoryId'] || ! isset($ctx['categories'][$item['categoryId']]))) {
                throw ApiError::badRequest('A menu item points to a category that does not exist');
            }
            foreach ($v['translations'] as $locale => $t) {
                if (! in_array((string) $locale, $ctx['locales'], true)) {
                    throw ApiError::badRequest("Unknown language {$locale}");
                }
                $tr = ['label' => trim((string) ($t['label'] ?? '')), 'url' => trim((string) ($t['url'] ?? '')), 'isVisible' => (bool) ($t['isVisible'] ?? true)];
                if ($item['linkType'] === 'EXTERNAL' && $tr['label'] !== '' && ! preg_match('#^(https://|tel:|mailto:)#', $tr['url'])) {
                    throw ApiError::badRequest("External link \"{$tr['label']}\" must start with https://, tel: or mailto:");
                }
                $item['translations'][(string) $locale] = $tr;
            }
            $item['children'] = self::menuItems($v['children'] ?? [], $depth + 1, $ctx);
            $out[] = $item;
        }

        return $out;
    }

    /** Replaces a menu's full tree in one transaction (order = array order). */
    public function updateMenu(Request $request, string $key): JsonResponse
    {
        $menu = Menu::where('key', $key)->first() ?? throw ApiError::notFound('Menu');
        $ctx = [
            'locales' => Languages::enabledCodes(true),
            'pages' => Page::whereNull('deleted_at')->pluck('id')->flip()->all(),
            'categories' => Category::pluck('id')->flip()->all(),
        ];
        $items = self::menuItems($request->input('items'), 1, $ctx);
        DB::transaction(function () use ($menu, $items) {
            MenuItem::where('menu_id', $menu->id)->whereNotNull('parent_id')->delete();
            MenuItem::where('menu_id', $menu->id)->delete();
            $insert = function (array $list, ?string $parentId) use (&$insert, $menu) {
                foreach ($list as $index => $i) {
                    $created = MenuItem::create([
                        'menu_id' => $menu->id, 'parent_id' => $parentId, 'link_type' => $i['linkType'],
                        'page_id' => $i['linkType'] === 'PAGE' ? $i['pageId'] : null, 'route_key' => $i['linkType'] === 'ROUTE' ? $i['routeKey'] : null,
                        'category_id' => $i['linkType'] === 'CATEGORY' ? $i['categoryId'] : null, 'is_visible' => $i['isVisible'], 'sort_order' => $index,
                    ]);
                    foreach ($i['translations'] as $locale => $t) {
                        if ($t['label'] !== '') {
                            MenuItemTranslation::create(['menu_item_id' => $created->id, 'locale' => $locale, 'label' => $t['label'], 'url' => $i['linkType'] === 'EXTERNAL' ? $t['url'] : null, 'is_visible' => $t['isVisible']]);
                        }
                    }
                    $insert($i['children'], $created->id);
                }
            };
            $insert($items, null);
        });
        Audit::log($request, 'menu.update', 'menu', $menu->key, ['items' => $items]);

        return response()->json(['ok' => true]);
    }

    /* ───── Settings ───── */

    private const SETTING_KEYS = ['business.contact', 'features'];

    public function settings(): JsonResponse
    {
        $texts = SettingTranslation::where('setting_key', 'general.texts')->get();

        return response()->json(['values' => (object) Settings::map(self::SETTING_KEYS), 'texts' => (object) $texts->mapWithKeys(fn ($t) => [$t->locale => $t->value])->all()]);
    }

    private static function settingValue(string $key, Request $request): array
    {
        $phone = ['present', 'nullable', 'string', 'max:40', 'regex:/^[+0-9 ()-]*$/'];
        $email = ['present', 'nullable', 'string', function ($a, $v, $fail) {
            if ($v !== null && $v !== '' && ! filter_var($v, FILTER_VALIDATE_EMAIL)) {
                $fail('Invalid email address');
            }
        }];
        if ($key === 'business.contact') {
            $b = $request->validate(['customerServicePhone' => $phone, 'customerServiceEmail' => $email, 'emergencyPhone' => $phone, 'holidayPhone' => $phone, 'holidayEmail' => $email, 'privacyEmail' => $email],
                ['*.regex' => 'Use digits, spaces, +, - and brackets only']);

            return array_map(fn ($v) => trim((string) $v), $b);
        }
        $b = $request->validate(['comingSoon' => ['required', 'boolean'], 'holidayDelivery' => ['required', 'boolean'], 'onlinePayments' => ['required', 'boolean'], 'aiAssistance' => ['required', 'boolean'], 'newsletter' => ['required', 'boolean']]);

        return array_map(fn ($v) => (bool) $v, $b);
    }

    public function updateSetting(Request $request, string $key): JsonResponse
    {
        if (! in_array($key, self::SETTING_KEYS, true)) {
            throw ApiError::badRequest('Unknown setting');
        }
        if ($key === 'features') {
            Actor::require($request, 'settings.manage');
        }
        $value = self::settingValue($key, $request);
        $row = Setting::where('key', $key)->first();
        $before = $row?->value;
        $row ? $row->forceFill(['value' => $value, 'updated_by' => Actor::id($request)])->save()
            : Setting::create(['key' => $key, 'group' => explode('.', $key)[0], 'value' => $value, 'is_public' => true, 'updated_by' => Actor::id($request)]);
        Audit::log($request, 'settings.update', 'setting', $key, ['before' => $before, 'after' => $value]);

        return response()->json(['key' => $key, 'value' => $value]);
    }

    public function updateTexts(Request $request, string $locale): JsonResponse
    {
        if (! in_array($locale, Languages::enabledCodes(true), true)) {
            throw ApiError::badRequest('Unknown language');
        }
        $b = $request->validate([
            'tagline' => ['present', 'nullable', 'string', 'max:160'], 'description' => ['present', 'nullable', 'string', 'max:600'],
            'openingHours' => ['present', 'nullable', 'string', 'max:200'], 'footerNote' => ['present', 'nullable', 'string', 'max:300'],
            'comingSoonTitle' => ['present', 'nullable', 'string', 'max:120'], 'comingSoonText' => ['present', 'nullable', 'string', 'max:400'],
            'emergencyMedicalNotice' => ['required', 'string', 'max:400'],
        ]);
        $value = array_map(fn ($v) => trim((string) $v), array_intersect_key($b, array_flip(Settings::TEXT_KEYS)));
        if (! Setting::where('key', 'general.texts')->exists()) {
            Setting::create(['key' => 'general.texts', 'group' => 'general', 'is_public' => true]);
        }
        $row = SettingTranslation::where('setting_key', 'general.texts')->where('locale', $locale)->first();
        $row ? SettingTranslation::where('setting_key', 'general.texts')->where('locale', $locale)->update(['value' => json_encode($value, JSON_UNESCAPED_UNICODE)])
            : SettingTranslation::create(['setting_key' => 'general.texts', 'locale' => $locale, 'value' => $value]);
        Audit::log($request, 'settings.texts_update', 'setting', "general.texts:{$locale}", $value);

        return response()->json(['locale' => $locale, 'value' => $value]);
    }

    /* ───── Languages ───── */

    public function languages(): JsonResponse
    {
        return response()->json(['items' => Language::orderBy('sort_order')->get()->map->toApi()->all()]);
    }

    public function updateLanguage(Request $request, string $code): JsonResponse
    {
        $b = $request->validate(['name' => ['required', 'string', 'min:1', 'max:40'], 'locale' => ['required', 'string', 'min:2', 'max:10'], 'isEnabled' => ['required', 'boolean'], 'isDefault' => ['required', 'boolean'], 'sortOrder' => ['required', 'integer', 'min:0', 'max:100']]);
        $all = Language::all();
        $current = $all->firstWhere('code', $code) ?? throw ApiError::notFound('Language');
        if ($b['isDefault'] && ! $b['isEnabled']) {
            throw ApiError::badRequest('The default language must be enabled');
        }
        if ($current->is_default && ! $b['isDefault']) {
            throw ApiError::badRequest('Choose another default language instead of unsetting this one');
        }
        if (! $b['isEnabled'] && $all->filter(fn ($l) => $l->is_enabled && $l->code !== $current->code)->isEmpty()) {
            throw ApiError::badRequest('At least one language must stay enabled');
        }
        $before = $current->toApi();
        DB::transaction(function () use ($b, $current) {
            if ($b['isDefault']) {
                Language::where('code', '<>', $current->code)->update(['is_default' => false]);
            }
            Language::where('code', $current->code)->update(['name' => trim($b['name']), 'locale' => trim($b['locale']), 'is_enabled' => $b['isEnabled'], 'is_default' => $b['isDefault'], 'sort_order' => $b['sortOrder']]);
        });
        Languages::forget();
        Audit::log($request, 'language.update', 'language', $current->code, ['before' => $before, 'after' => $b]);

        return $this->languages();
    }

    /* ───── Interface texts ───── */

    public function strings(Request $request): JsonResponse
    {
        $f = $request->validate(['namespace' => ['sometimes', 'nullable', 'string', 'max:40'], 'q' => ['sometimes', 'nullable', 'string', 'max:100'], 'missing' => ['sometimes', Rule::in(['1'])]]);
        $locales = Languages::enabledCodes();
        $rows = TranslationString::when(! empty($f['namespace']), fn ($q) => $q->where('namespace', $f['namespace']))->orderBy('namespace')->orderBy('key')->get();
        $byKey = [];
        foreach ($rows as $r) {
            $id = "{$r->namespace}.{$r->key}";
            $byKey[$id] ??= ['namespace' => $r->namespace, 'key' => $r->key, 'values' => []];
            $byKey[$id]['values'][$r->locale] = $r->value;
        }
        $items = array_values($byKey);
        if (! empty($f['q'])) {
            $needle = mb_strtolower($f['q']);
            $items = array_values(array_filter($items, fn ($i) => str_contains(mb_strtolower($i['key']), $needle) || collect($i['values'])->contains(fn ($v) => str_contains(mb_strtolower((string) $v), $needle))));
        }
        if (! empty($f['missing'])) {
            $items = array_values(array_filter($items, fn ($i) => collect($locales)->contains(fn ($l) => empty($i['values'][$l]))));
        }

        return response()->json(['locales' => $locales, 'namespaces' => $rows->pluck('namespace')->unique()->values()->all(), 'items' => array_map(fn ($i) => array_merge($i, ['values' => (object) $i['values']]), $items)]);
    }

    public function updateString(Request $request): JsonResponse
    {
        $b = $request->validate(['namespace' => ['required', 'string', 'regex:/^[a-z_]+$/', 'max:40'], 'key' => ['required', 'string', 'regex:/^[a-zA-Z0-9_.]+$/', 'max:120'], 'locale' => ['required', 'string', 'max:10'], 'value' => ['present', 'nullable', 'string', 'max:2000']]);
        $value = (string) ($b['value'] ?? '');
        if (! in_array($b['locale'], Languages::enabledCodes(true), true)) {
            throw ApiError::badRequest('Unknown language');
        }
        // Only existing keys can be translated; keys are defined by the application.
        if (! TranslationString::where('namespace', $b['namespace'])->where('key', $b['key'])->exists()) {
            throw ApiError::badRequest('Unknown translation key');
        }
        $row = TranslationString::where('namespace', $b['namespace'])->where('key', $b['key'])->where('locale', $b['locale'])->first();
        $row ? $row->forceFill(['value' => $value, 'updated_by' => Actor::id($request)])->save()
            : $row = TranslationString::create(['namespace' => $b['namespace'], 'key' => $b['key'], 'locale' => $b['locale'], 'value' => $value, 'updated_by' => Actor::id($request)]);
        Audit::log($request, 'translation.update', 'translation_string', "{$b['namespace']}.{$b['key']}:{$b['locale']}", ['value' => $value]);

        return response()->json($row->fresh()->toApi());
    }
}

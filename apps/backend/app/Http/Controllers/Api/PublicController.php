<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Model;
use App\Models\Page;
use App\Models\PageTranslation;
use App\Services\Catalogue;
use App\Services\Languages;
use App\Services\Menus;
use App\Services\Pages;
use App\Services\Settings;
use App\Services\Translations;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** /api/public: anonymous, cacheable data for the website (modules/public/routes.ts). */
class PublicController extends Controller
{
    private const CACHE = 'public, max-age=30, stale-while-revalidate=120';

    public function site(Request $request): JsonResponse
    {
        $locale = Languages::require($request->query('locale'));
        $def = Languages::defaultCode();
        $now = now();
        $systemPaths = [];
        foreach (PageTranslation::where('locale', $locale)->whereHas('page', fn ($q) => $q->whereNull('deleted_at')->whereNotNull('system_key'))->with('page')->get() as $t) {
            if (Pages::isLive($t, $now)) {
                $systemPaths[$t->page->system_key] = Pages::localePath($locale, $t->slug);
            }
        }

        return response()->json([
            'locale' => $locale,
            'defaultLocale' => $def,
            'languages' => Languages::publicList(),
            'settings' => Settings::publicSettings($locale, $def),
            'menus' => Menus::public($locale),
            'strings' => (object) Translations::bundle($locale),
            'systemPaths' => (object) $systemPaths,
        ])->header('Cache-Control', self::CACHE);
    }

    public function languages(): JsonResponse
    {
        return response()->json(['defaultLocale' => Languages::defaultCode(), 'items' => Languages::publicList()]);
    }

    public function page(Request $request): JsonResponse
    {
        $locale = Languages::require($request->query('locale'));
        $slug = (string) $request->query('slug', '');
        if (strlen($slug) > 200) {
            $slug = substr($slug, 0, 200);
        }
        if ($page = Pages::findLive($locale, $slug)) {
            return response()->json(['page' => $page])->header('Cache-Control', self::CACHE);
        }

        // Not live here: which languages have it (never served under the wrong language).
        return response()->json([
            'error' => ['code' => 'NOT_FOUND', 'message' => 'Page not found'],
            'availableIn' => array_values(array_filter(Pages::otherLanguageVersions($slug), fn ($v) => $v['locale'] !== $locale)),
        ], 404);
    }

    /** Every live page and product address, for the XML sitemap and hreflang. */
    public function sitemap(): JsonResponse
    {
        $locales = Languages::enabledCodes();
        $now = now();
        $entries = [];
        foreach (Page::whereNull('deleted_at')->with('translations')->get() as $p) {
            $live = $p->translations->filter(fn ($t) => in_array($t->locale, $locales, true) && Pages::isLive($t, $now));
            foreach ($live as $t) {
                if (str_starts_with((string) (((array) $t->seo)['robots'] ?? ''), 'noindex')) {
                    continue;
                }
                $entries[] = [
                    'path' => Pages::localePath($t->locale, $t->slug),
                    'lastModified' => Model::iso($t->updated_at),
                    'alternates' => $live->map(fn ($o) => ['locale' => $o->locale, 'path' => Pages::localePath($o->locale, $o->slug)])->values()->all(),
                ];
            }
        }

        return response()->json(['entries' => array_merge($entries, Catalogue::sitemapEntries())]);
    }
}

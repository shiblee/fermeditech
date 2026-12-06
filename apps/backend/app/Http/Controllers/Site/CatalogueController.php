<?php

namespace App\Http\Controllers\Site;

use App\Services\SiteData;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** Catalogue pages (components/catalogue/routes.tsx): listing, category, product, compare and manuals. */
class CatalogueController extends SiteController
{
    private const SEGMENTS = ['products' => ['nl' => 'producten', 'en' => 'products'], 'manuals' => ['nl' => 'handleidingen', 'en' => 'manuals'], 'compare' => ['nl' => 'vergelijken', 'en' => 'compare']];

    /** The query string with repeated keys kept (?manufacturer=a&manufacturer=b), which PHP's $_GET would drop. */
    public static function query(Request $request): array
    {
        $out = [];
        foreach (explode('&', (string) $request->getQueryString()) as $pair) {
            if ($pair === '') {
                continue;
            }
            [$k, $v] = array_pad(explode('=', $pair, 2), 2, '');
            $out[urldecode($k)][] = urldecode($v);
        }

        return $out;
    }

    private static function one(array $q, string $k): ?string
    {
        return $q[$k][0] ?? null;
    }

    /** Values of a filter: repeated keys or comma-separated, empty values dropped. */
    private static function many(array $q, string $k): array
    {
        $values = [];
        foreach ($q[$k] ?? [] as $v) {
            foreach (explode(',', $v) as $x) {
                if ($x !== '') {
                    $values[] = $x;
                }
            }
        }

        return $values;
    }

    private function site(Request $request, string $locale, string $kind, string $segment): ?array
    {
        if ((self::SEGMENTS[$kind][$locale] ?? null) !== $segment) {
            return null;
        }

        return self::base($request, $locale);
    }

    private static function languagesMeta(array $site, array $paths): array
    {
        return self::hreflang($paths, $site);
    }

    /** "More information" / request links: the site's contact form, pre-filled (or e-mail as a fallback). */
    private static function infoMailto(array $site, string $subjectTemplate): ?string
    {
        $email = $site['settings']['contact']['customerServiceEmail'] ?? '';

        return $email ? "mailto:{$email}?subject=".str_replace(rawurlencode('{name}'), '{name}', rawurlencode($subjectTemplate)) : null;
    }

    public function listing(Request $request): Response
    {
        // Route values are read by name (route defaults are passed after the address values, not by name).
        [$locale, $segment, $category] = [$request->route('locale'), $request->route('segment'), $request->route('category')];
        $base = $this->site($request, $locale, 'products', $segment);
        if (! $base) {
            return $this->notFound($request, $locale);
        }
        $site = $base['site'];
        $t = $base['t'];
        [, $cats] = SiteData::catalogue('categories', ['locale' => $locale]);
        $categories = $cats['items'] ?? [];
        $cat = $category !== null ? collect($categories)->firstWhere('slug', rawurldecode($category)) : null;
        if ($category !== null && ! $cat) {
            return $this->notFound($request, $locale);
        }
        $q = self::query($request);
        $view = self::one($q, 'view') === 'list' ? 'list' : 'grid';
        $params = array_filter([
            'locale' => $locale, 'category' => $cat['slug'] ?? null, 'q' => self::one($q, 'q'),
            'manufacturer' => implode(',', self::many($q, 'manufacturer')), 'availability' => implode(',', self::many($q, 'availability')),
            'available' => self::one($q, 'available'), 'sort' => self::one($q, 'sort'),
        ], fn ($v) => $v !== null && $v !== '');
        foreach ($q as $k => $v) {
            if (preg_match('/^spec_[a-z0-9_]+$/', $k) && ($v[0] ?? '') !== '') {
                $params[$k] = $v[0];
            }
        }
        // No paging: every matching product is shown on one page (48 is the API's maximum).
        $params['page'] = '1';
        $params['pageSize'] = '48';
        [$status, $listing] = SiteData::catalogue('products', $params);
        if ($status !== 200) {
            return $this->notFound($request, $locale);
        }
        $seg = $locale === 'nl' ? 'producten' : 'products';
        $listBase = "/{$locale}/{$seg}";
        $action = $cat ? "{$listBase}/c/{$cat['slug']}" : $listBase;
        $hasFilters = ! empty($params['q']) || ! empty($params['manufacturer']) || ! empty($params['availability']) || ! empty($params['available'])
            || collect($params)->keys()->contains(fn ($k) => str_starts_with($k, 'spec_'));
        $alternates = [['locale' => $locale, 'path' => $action]];
        foreach ($site['languages'] as $l) {
            if ($l['code'] === $locale) {
                continue;
            }
            $alt = $cat ? collect($cat['alternates'])->firstWhere('locale', $l['code']) : null;
            $alternates[] = ['locale' => $l['code'], 'path' => $cat ? ($alt['path'] ?? "/{$l['code']}/".($l['code'] === 'nl' ? 'producten' : 'products')) : "/{$l['code']}/".($l['code'] === 'nl' ? 'producten' : 'products')];
        }
        $contactPath = $site['systemPaths']['contact'] ?? null;
        $infoHref = $contactPath
            ? "{$contactPath}?type=PRODUCT_INFO&product={id}&subject=".str_replace(rawurlencode('{name}'), '{name}', rawurlencode($t('product.infoSubject'))).'#contactformulier'
            : self::infoMailto($site, $t('product.infoSubject'));
        if ($cat) {
            $paths = $cat['alternates'];
            $meta = ['title' => (($cat['seo']['title'] ?? '') ?: "{$cat['name']} | {$site['settings']['company']['name']}"), 'description' => ($cat['seo']['description'] ?? '') ?: null, 'canonical' => self::siteUrl().$cat['path']];
        } else {
            $paths = array_map(fn ($l) => ['locale' => $l['code'], 'path' => "/{$l['code']}/".($l['code'] === 'nl' ? 'producten' : 'products')], $site['languages']);
            $meta = ['title' => $t('catalogue.title').' | '.$site['settings']['company']['name'], 'description' => $t('catalogue.intro'), 'canonical' => self::siteUrl()."/{$locale}/{$segment}"];
        }
        $meta['alternates'] = self::languagesMeta($site, $paths);

        return response()->view('site.catalogue.listing', $base + compact('listing', 'categories', 'cat', 'q', 'view', 'params', 'action', 'listBase', 'hasFilters', 'alternates', 'infoHref', 'meta'));
    }

    public function product(Request $request): Response
    {
        [$locale, $segment, $slug] = [$request->route('locale'), $request->route('segment'), $request->route('slug')];
        $base = $this->site($request, $locale, 'products', $segment);
        if (! $base) {
            return $this->notFound($request, $locale);
        }
        [$status, $data] = SiteData::catalogue('product', ['locale' => $locale], [rawurldecode($slug)]);
        if ($status !== 200) {
            return $this->notFound($request, $locale);
        }
        $p = $data['product'];
        $site = $base['site'];
        $robots = ($p['seo']['robots'] ?? null) ?: 'index,follow';
        $meta = [
            'title' => (($p['seo']['title'] ?? '') ?: "{$p['name']} | {$p['manufacturer']['name']} | {$site['settings']['company']['name']}"),
            'description' => (($p['seo']['description'] ?? '') ?: $p['shortDescription']) ?: null,
            'canonical' => self::siteUrl()."/{$locale}/{$segment}/{$p['slug']}", 'alternates' => self::languagesMeta($site, $p['alternates']), 'robots' => self::robots($robots),
            'og' => ['title' => $p['name'], 'description' => $p['shortDescription'], 'url' => self::siteUrl()."/{$locale}/{$segment}/{$p['slug']}", 'image' => isset($p['images'][0]) ? self::siteUrl().$p['images'][0]['large'] : null],
        ];

        return response()->view('site.catalogue.product', $base + ['p' => $p, 'alternates' => $p['alternates'], 'meta' => $meta, 'siteUrl' => self::siteUrl()]);
    }

    public function compare(Request $request): Response
    {
        [$locale, $segment, $compare] = [$request->route('locale'), $request->route('segment'), $request->route('compare')];
        $base = $this->site($request, $locale, 'products', $segment);
        if (! $base || (self::SEGMENTS['compare'][$locale] ?? null) !== $compare) {
            return $this->notFound($request, $locale);
        }
        $site = $base['site'];
        $ids = array_slice(array_values(array_filter(explode(',', (string) (self::query($request)['ids'][0] ?? '')), fn ($x) => preg_match('/^[0-9a-f-]{36}$/i', $x))), 0, 4);
        $data = $ids ? (SiteData::catalogue('compare', ['locale' => $locale, 'ids' => implode(',', $ids)])[1] ?? []) : [];
        $alternates = array_map(fn ($l) => ['locale' => $l['code'], 'path' => "/{$l['code']}/".($l['code'] === 'nl' ? 'producten/vergelijken' : 'products/compare')], $site['languages']);

        return response()->view('site.catalogue.compare', $base + [
            'items' => $data['items'] ?? [], 'attributes' => $data['attributes'] ?? [], 'alternates' => $alternates,
            'listBase' => "/{$locale}/{$segment}", 'compareBase' => "/{$locale}/{$segment}/{$compare}",
            'meta' => ['title' => $base['t']('catalogue.compareTitle').' | '.$site['settings']['company']['name'], 'robots' => 'noindex, follow'],
        ]);
    }

    public function manuals(Request $request): Response
    {
        [$locale, $segment] = [$request->route('locale'), $request->route('segment')];
        $base = $this->site($request, $locale, 'manuals', $segment);
        if (! $base) {
            return $this->notFound($request, $locale);
        }
        $manuals = SiteData::catalogue('manuals', ['locale' => $locale])[1]['items'] ?? [];
        if (! $manuals) {
            return $this->notFound($request, $locale);
        }
        $site = $base['site'];
        $paths = array_map(fn ($l) => ['locale' => $l['code'], 'path' => "/{$l['code']}/".self::SEGMENTS['manuals'][$l['code']]], $site['languages']);

        return response()->view('site.catalogue.manuals', $base + ['manuals' => $manuals, 'alternates' => $paths, 'meta' => [
            'title' => $base['t']('manuals.title').' | '.$site['settings']['company']['name'], 'description' => $base['t']('manuals.intro'),
            'canonical' => self::siteUrl()."/{$locale}/{$segment}", 'alternates' => self::languagesMeta($site, $paths),
        ]]);
    }
}

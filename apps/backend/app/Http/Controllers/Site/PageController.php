<?php

namespace App\Http\Controllers\Site;

use App\Services\SiteData;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** CMS pages, the language redirect on "/", robots.txt and sitemap.xml (app/[locale]/[[...slug]], robots, sitemap). */
class PageController extends SiteController
{
    /** "/" → the visitor's saved language, else the browser language, else Dutch. */
    public function root(Request $request): RedirectResponse
    {
        $saved = $request->cookies->get('ft_lang');
        $lang = in_array($saved, ['nl', 'en'], true) ? $saved : (preg_match('/^\s*en\b/i', (string) $request->header('accept-language')) ? 'en' : 'nl');

        return redirect("/{$lang}", 302);
    }

    public function show(Request $request, string $locale, ?string $slug = null): Response
    {
        $base = self::base($request, $locale);
        if (! $base) {
            return response()->view('site.global-not-found', [], 404);
        }
        $slug = trim(rawurldecode((string) $slug), '/');
        ['page' => $page, 'availableIn' => $availableIn] = SiteData::page($locale, $slug);
        if (! $page) {
            return $this->notFound($request, $locale, $availableIn);
        }
        $site = $base['site'];
        $t = $base['t'];
        $seo = (array) ($page['seo'] ?? []);
        $path = $page['slug'] ? "/{$locale}/{$page['slug']}" : "/{$locale}";
        $title = ($seo['title'] ?? '') ?: "{$page['title']} | {$site['settings']['company']['name']}";
        $isHome = $page['systemKey'] === 'home';
        $homePath = $site['systemPaths']['home'] ?? "/{$locale}";
        $company = $site['settings']['company'];
        $address = $site['settings']['address'];
        $contact = $site['settings']['contact'];
        $jsonLd = $isHome
            ? array_filter(['@context' => 'https://schema.org', '@type' => 'Organization', 'name' => $company['legalName'] ?: $company['name'], 'url' => self::siteUrl()."/{$locale}",
                'email' => ($contact['customerServiceEmail'] ?? '') ?: null, 'telephone' => ($contact['customerServicePhone'] ?? '') ?: null,
                'address' => ['@type' => 'PostalAddress', 'streetAddress' => $address['street'], 'postalCode' => $address['postalCode'], 'addressLocality' => $address['city'], 'addressCountry' => $address['country']]], fn ($v) => $v !== null)
            : ['@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => [
                ['@type' => 'ListItem', 'position' => 1, 'name' => $t('common.home'), 'item' => self::siteUrl().$homePath],
                ['@type' => 'ListItem', 'position' => 2, 'name' => $page['title'], 'item' => self::siteUrl()."/{$locale}/{$page['slug']}"],
            ]];
        // On the homepage the first hero's title is the page heading; otherwise a hidden heading names the page.
        $first = $page['sections'][0] ?? null;
        $heroHeading = $isHome && ($first['type'] ?? null) === 'hero' && collect($first['data']['slides'] ?? [])->contains('isVisible', true);
        $robots = $seo['robots'] ?? 'index,follow';

        return response()->view('site.page', $base + [
            'page' => $page, 'alternates' => $page['alternates'], 'isHome' => $isHome, 'homePath' => $homePath, 'heroHeading' => $heroHeading,
            'jsonLd' => $jsonLd, 'hasPartnersSection' => collect($page['sections'])->contains('type', 'partners'),
            'meta' => [
                'title' => $title, 'description' => ($seo['description'] ?? '') ?: (($page['summary'] ?? '') ?: null),
                'canonical' => (($seo['canonical'] ?? '') ?: null) ?? self::siteUrl().$path, 'alternates' => self::hreflang($page['alternates'], $site),
                'robots' => self::robots($robots),
                'og' => ['title' => ($seo['ogTitle'] ?? '') ?: $title, 'description' => (($seo['ogDescription'] ?? '') ?: ($seo['description'] ?? '')) ?: null, 'url' => self::siteUrl().$path, 'image' => ($seo['ogImage'] ?? '') ?: null],
            ],
        ]);
    }

    public function robotsTxt(): Response
    {
        return response("User-Agent: *\nAllow: /\nDisallow: /admin\nDisallow: /manufacturer\nDisallow: /api/\n\nSitemap: ".self::siteUrl()."/sitemap.xml\n", 200, ['Content-Type' => 'text/plain; charset=utf-8']);
    }

    /** Only live, indexable translations, each with its hreflang alternates. */
    public function sitemap(): Response
    {
        [, $data] = SiteData::call(\App\Http\Controllers\Api\PublicController::class, 'sitemap');
        $base = self::siteUrl();
        $xml = '<?xml version="1.0" encoding="UTF-8"?>'."\n".'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'."\n";
        foreach ($data['entries'] ?? [] as $e) {
            $xml .= "<url>\n<loc>".e($base.$e['path'])."</loc>\n";
            foreach ($e['alternates'] as $a) {
                $xml .= '<xhtml:link rel="alternate" hreflang="'.e($a['locale']).'" href="'.e($base.$a['path']).'" />'."\n";
            }
            $xml .= '<lastmod>'.e($e['lastModified'])."</lastmod>\n</url>\n";
        }

        return response($xml.'</urlset>'."\n", 200, ['Content-Type' => 'application/xml']);
    }
}

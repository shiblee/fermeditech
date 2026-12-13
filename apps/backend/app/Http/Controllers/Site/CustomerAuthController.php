<?php

namespace App\Http\Controllers\Site;

use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** Customer portal sign-in pages on the website: /nl/klant/{inloggen,…} and /en/customer/{login,…}, plus the request-access form. */
class CustomerAuthController extends SiteController
{
    public const SEGMENTS = [
        'nl' => ['base' => 'klant', 'pages' => ['login' => 'inloggen', 'forgot' => 'wachtwoord-vergeten', 'newPassword' => 'nieuw-wachtwoord', 'request' => 'toegang-aanvragen']],
        'en' => ['base' => 'customer', 'pages' => ['login' => 'login', 'forgot' => 'forgot-password', 'newPassword' => 'new-password', 'request' => 'request-access']],
    ];

    private const TITLES = ['login' => 'signIn', 'forgot' => 'forgotTitle', 'newPassword' => 'newTitle', 'request' => 'requestTitle'];

    public static function path(string $lang, string $page): string
    {
        $lang = $lang === 'en' ? 'en' : 'nl';
        $s = self::SEGMENTS[$lang];

        return "/{$lang}/{$s['base']}/{$s['pages'][$page]}";
    }

    public function show(Request $request): Response
    {
        [$locale, $base, $slug] = [$request->route('locale'), $request->route('base'), $request->route('page')];
        $s = self::SEGMENTS[$locale] ?? null;
        $page = $s && $base === $s['base'] ? array_search($slug, $s['pages'], true) : false;
        $site = $page ? self::base($request, $locale) : null;
        if (! $site) {
            return $this->notFound($request, $locale);
        }
        $texts = json_decode(file_get_contents(resource_path('data/customer-auth.json')), true);
        $a = fn (string $k) => $texts[$k][$locale === 'en' ? 1 : 0];
        $alternates = [];
        foreach ($site['site']['languages'] as $l) {
            if (isset(self::SEGMENTS[$l['code']])) {
                $alternates[] = ['locale' => $l['code'], 'path' => self::path($l['code'], $page)];
            }
        }

        return response()->view('site.customer-auth', $site + ['page' => $page, 'lang' => $locale, 'a' => $a, 'alternates' => $alternates,
            'meta' => ['title' => $a(self::TITLES[$page]).' · '.$a('label').' · Fermeditech', 'robots' => 'noindex, nofollow']]);
    }
}

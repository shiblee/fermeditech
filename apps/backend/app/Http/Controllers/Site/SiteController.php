<?php

namespace App\Http\Controllers\Site;

use App\Http\Controllers\Controller;
use App\Models\Session;
use App\Services\SiteData;
use App\Support\Crypto;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** Shared helpers for the website controllers. */
abstract class SiteController extends Controller
{
    protected static function siteUrl(): string
    {
        return rtrim((string) config('fermeditech.web_origin'), '/');
    }

    /** Translation lookup with the key as visible fallback (lib/format.ts tr). */
    protected static function translator(array $site): \Closure
    {
        return fn (string $key) => $site['strings'][$key] ?? $key;
    }

    /** A signed-in admin (two-factor passed when required) sees the real site while Coming Soon is on. */
    protected static function isAdminPreview(Request $request): bool
    {
        $token = $request->cookies->get('ft_sid');
        if (! is_string($token) || strlen($token) < 20) {
            return false;
        }
        $s = Session::with('user')->find(Crypto::sha256($token));
        if (! $s || ! $s->user || $s->user->type !== 'ADMIN' || ! $s->user->is_active || $s->expires_at->isPast()) {
            return false;
        }

        return ! config('fermeditech.admin_mfa_required') || $s->mfa_passed;
    }

    /** Common view data: site, translator, Coming Soon. Null when the language does not exist. */
    protected static function base(Request $request, string $locale): ?array
    {
        $site = SiteData::site($locale);
        if (! $site) {
            return null;
        }

        return ['site' => $site, 't' => self::translator($site), 'comingSoon' => ($site['settings']['features']['comingSoon'] ?? false) && ! self::isAdminPreview($request)];
    }

    /** hreflang links for a set of alternates. */
    protected static function hreflang(array $alternates, array $site): array
    {
        $out = [];
        foreach ($alternates as $a) {
            $lang = collect($site['languages'])->firstWhere('code', $a['locale']);
            if ($lang) {
                $out[$lang['locale']] = self::siteUrl().$a['path'];
            }
        }
        $def = collect($alternates)->firstWhere('locale', $site['defaultLocale']);
        if ($def) {
            $out['x-default'] = self::siteUrl().$def['path'];
        }

        return $out;
    }

    protected static function robots(string $value): string
    {
        return (str_starts_with($value, 'noindex') ? 'noindex' : 'index').', '.(str_ends_with($value, 'nofollow') ? 'nofollow' : 'follow');
    }

    /** 404 inside a language; links to the page in another language when it exists there. */
    protected function notFound(Request $request, string $locale, array $availableIn = []): Response
    {
        $base = self::base($request, $locale);
        if (! $base) {
            return response()->view('site.global-not-found', [], 404);
        }

        return response()->view('site.not-found', $base + ['alternates' => [], 'availableIn' => $availableIn, 'meta' => ['title' => $base['site']['settings']['company']['name'], 'robots' => 'noindex, follow']], 404);
    }
}

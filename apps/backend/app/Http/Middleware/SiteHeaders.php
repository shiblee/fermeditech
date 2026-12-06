<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;

/**
 * Website pages (proxy.ts in the Next.js version): Content Security Policy, and the ft_lang cookie that remembers
 * the language the visitor browses in (used for "/" and the manufacturer sign-in link).
 */
class SiteHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        // A fresh nonce per request for the few inline scripts (pre-paint class, structured data).
        $nonce = base64_encode(random_bytes(16));
        \Illuminate\Support\Facades\View::share('cspNonce', $nonce);
        $response = $next($request);
        $csp = implode('; ', array_filter([
            "default-src 'self'", "script-src 'self' 'nonce-{$nonce}'", "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "font-src 'self'",
            "connect-src 'self'", 'frame-src https://www.openstreetmap.org', "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
            app()->environment('production') ? 'upgrade-insecure-requests' : null,
        ]));
        $response->headers->set('Content-Security-Policy', $csp);
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        $response->headers->set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
        if (app()->environment('production')) {
            $response->headers->set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
        }
        $first = explode('/', trim($request->path(), '/'))[0] ?? '';
        if (in_array($first, ['nl', 'en'], true) && $request->cookies->get('ft_lang') !== $first) {
            $response->headers->setCookie(Cookie::create('ft_lang', $first, now()->addYear(), '/', null, false, false, false, Cookie::SAMESITE_LAX));
        }

        return $response;
    }
}

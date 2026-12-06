<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Security headers for every API response; no caching except for /api/public. */
class ApiHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $h = $response->headers;
        $h->set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; img-src 'self'");
        $h->set('Cross-Origin-Resource-Policy', 'same-site');
        $h->set('X-Content-Type-Options', 'nosniff');
        $h->set('X-Frame-Options', 'SAMEORIGIN');
        $h->set('Referrer-Policy', 'no-referrer');
        if (app()->environment('production')) {
            $h->set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
        }
        if (! $request->is('api/public', 'api/public/*')) {
            $h->set('Cache-Control', 'no-store');
        }

        return $response;
    }
}

<?php

namespace App\Http\Middleware;

use App\Exceptions\ApiError;
use App\Support\AuthContext;
use App\Support\Crypto;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * CSRF defence in depth: (1) Origin/Referer must match WEB_ORIGIN for every state-changing request;
 * (2) with a session, X-CSRF-Token must equal the session's CSRF secret.
 */
class CsrfProtection
{
    public function handle(Request $request, Closure $next): Response
    {
        if (in_array($request->method(), ['GET', 'HEAD', 'OPTIONS'], true)) {
            return $next($request);
        }
        $origin = $request->headers->get('origin');
        if (! $origin && ($referer = $request->headers->get('referer'))) {
            $p = parse_url($referer);
            $origin = isset($p['scheme'], $p['host']) ? $p['scheme'].'://'.$p['host'].(isset($p['port']) ? ':'.$p['port'] : '') : null;
        }
        if ($origin && $origin !== config('fermeditech.web_origin')) {
            throw new ApiError(403, 'BAD_ORIGIN', 'Cross-origin request rejected');
        }
        if (! $origin && app()->environment('production')) {
            throw new ApiError(403, 'BAD_ORIGIN', 'Missing Origin header');
        }
        if ($auth = AuthContext::of($request)) {
            if (! Crypto::safeEqual((string) $request->headers->get('x-csrf-token', ''), (string) $auth->session->csrf_secret)) {
                throw new ApiError(403, 'CSRF', 'Invalid CSRF token');
            }
        }

        return $next($request);
    }
}

<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * One main address (WEB_ORIGIN, e.g. https://www.fermeditech.nl). On the live server every other domain that points
 * here (fermeditech.nl without www, fermeditech.com, …) and plain http:// forward permanently to it, keeping the
 * path and query, so old links and search results keep working.
 */
class CanonicalHost
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! app()->environment('production')) {
            return $next($request);
        }
        $origin = parse_url((string) config('fermeditech.web_origin'));
        $host = $origin['host'] ?? null;
        $scheme = $origin['scheme'] ?? 'https';
        if ($host && (strcasecmp($request->getHost(), $host) !== 0 || ($scheme === 'https' && ! $request->isSecure()))) {
            return redirect()->away("{$scheme}://{$host}".$request->getRequestUri(), 301);
        }

        return $next($request);
    }
}

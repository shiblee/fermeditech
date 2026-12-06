<?php

namespace App\Http\Middleware;

use App\Exceptions\ApiError;
use App\Support\AuthContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Manufacturer area routes (/api/manufacturer): an account linked to a manufacturer. */
class RequireManufacturer
{
    public function handle(Request $request, Closure $next): Response
    {
        $auth = AuthContext::of($request);
        if (! $auth) {
            throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in');
        }
        if ($auth->user->type !== 'MANUFACTURER' || ! $auth->user->manufacturer_id) {
            throw ApiError::forbidden();
        }

        return $next($request);
    }
}

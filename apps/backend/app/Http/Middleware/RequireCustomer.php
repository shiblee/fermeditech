<?php

namespace App\Http\Middleware;

use App\Exceptions\ApiError;
use App\Services\CustomerPortal;
use App\Support\AuthContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Customer portal routes (/api/customer): a CUSTOMER account linked to an active organisation. */
class RequireCustomer
{
    public function handle(Request $request, Closure $next): Response
    {
        $auth = AuthContext::of($request);
        if (! $auth) {
            throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in');
        }
        $membership = CustomerPortal::membership($auth->user) ?? throw ApiError::forbidden();
        $request->attributes->set('customer', $membership);

        return $next($request);
    }
}

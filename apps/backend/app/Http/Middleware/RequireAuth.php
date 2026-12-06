<?php

namespace App\Http\Middleware;

use App\Exceptions\ApiError;
use App\Support\AuthContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireAuth
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! AuthContext::of($request)) {
            throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in');
        }

        return $next($request);
    }
}

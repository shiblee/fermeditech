<?php

namespace App\Http\Middleware;

use App\Exceptions\ApiError;
use App\Support\AuthContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Route guard, after RequireAdmin: permission:products.view,products.edit */
class Permission
{
    public function handle(Request $request, Closure $next, string ...$permissions): Response
    {
        $auth = AuthContext::of($request);
        foreach ($permissions as $p) {
            if (! $auth?->can($p)) {
                throw ApiError::forbidden("Missing permission: {$p}");
            }
        }

        return $next($request);
    }
}

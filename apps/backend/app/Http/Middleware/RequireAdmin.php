<?php

namespace App\Http\Middleware;

use App\Exceptions\ApiError;
use App\Support\AuthContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Admin panel routes. When two-factor sign-in is required, the admin must have enrolled and passed it. */
class RequireAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        $auth = AuthContext::of($request);
        if (! $auth) {
            throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in');
        }
        if ($auth->user->type !== 'ADMIN') {
            throw ApiError::forbidden();
        }
        if ($auth->requiresMfa) {
            if (! $auth->mfaEnabled()) {
                throw new ApiError(403, 'MFA_SETUP_REQUIRED', 'Set up two-factor authentication first');
            }
            if (! $auth->session->mfa_passed) {
                throw new ApiError(403, 'MFA_REQUIRED', 'Two-factor verification required');
            }
        }
        $response = $next($request);
        $response->headers->set('X-Robots-Tag', 'noindex, nofollow');

        return $response;
    }
}

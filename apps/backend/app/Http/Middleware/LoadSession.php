<?php

namespace App\Http\Middleware;

use App\Models\Session;
use App\Support\AuthContext;
use App\Support\Crypto;
use App\Support\Sessions;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;

/** Loads the session (if any) and enforces the admin idle timeout. Never fails for anonymous visitors. */
class LoadSession
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->cookies->get(Sessions::SESSION_COOKIE);
        $clear = false;
        if (is_string($token) && strlen($token) >= 20) {
            $id = Crypto::sha256($token);
            $session = Session::with('user')->find($id);
            $user = $session?->user;
            $now = now();
            $idle = (int) config('fermeditech.admin_session_idle_min') * 60;
            $expired = ! $session || ! $user || ! $user->is_active || $user->deleted_at
                || $session->expires_at->lt($now)
                || ($user->type === 'ADMIN' && $session->last_seen_at->diffInSeconds($now) > $idle);
            if ($expired) {
                $session?->delete();
                $clear = true;
            } else {
                // Touch at most once a minute to limit writes.
                if ($session->last_seen_at->diffInSeconds($now) > 60) {
                    $session->forceFill(['last_seen_at' => $now])->save();
                }
                $request->attributes->set('auth', new AuthContext(
                    $session,
                    $user,
                    AuthContext::adminMfaRequired($user->type),
                    AuthContext::permissionsFor($user->type),
                ));
            }
        }
        $response = $next($request);
        if ($clear) {
            $response->headers->clearCookie(Sessions::SESSION_COOKIE, '/', null, app()->environment('production'), true, Cookie::SAMESITE_LAX);
        }

        return $response;
    }
}

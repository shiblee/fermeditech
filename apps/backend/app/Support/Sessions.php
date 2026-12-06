<?php

namespace App\Support;

use App\Models\Session;
use App\Models\User;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;

/**
 * Cookie sessions, as in the Node.js version:
 * - ft_sid: HttpOnly, SameSite=Lax random token; only its SHA-256 is stored (sessions.id).
 * - ft_csrf: readable token; state-changing requests echo it in X-CSRF-Token.
 */
final class Sessions
{
    public const SESSION_COOKIE = 'ft_sid';

    public const CSRF_COOKIE = 'ft_csrf';

    private static function secure(): bool
    {
        return app()->environment('production');
    }

    private static function cookie(string $name, string $value, int $expiresAt, bool $httpOnly): Cookie
    {
        return Cookie::create($name, $value, $expiresAt, '/', null, self::secure(), $httpOnly, true, Cookie::SAMESITE_LAX);
    }

    /** Creates a session and sets both cookies on the response. Returns the CSRF token. */
    public static function create(Request $request, Response $response, User $user): string
    {
        $token = Crypto::randomToken();
        $csrf = Crypto::randomToken(24);
        $expires = now()->addHours((int) config('fermeditech.admin_session_max_hours'));
        Session::create([
            'id' => Crypto::sha256($token),
            'user_id' => $user->id,
            'csrf_secret' => $csrf,
            'ip' => $request->ip(),
            'user_agent' => mb_substr((string) $request->userAgent(), 0, 300) ?: null,
            'expires_at' => $expires,
            'last_seen_at' => now(),
        ]);
        $response->headers->setCookie(self::cookie(self::SESSION_COOKIE, $token, $expires->getTimestamp(), true));
        $response->headers->setCookie(self::cookie(self::CSRF_COOKIE, $csrf, $expires->getTimestamp(), false));

        return $csrf;
    }

    public static function destroy(Request $request, Response $response): void
    {
        if ($auth = AuthContext::of($request)) {
            Session::whereKey($auth->session->id)->delete();
        }
        $response->headers->clearCookie(self::SESSION_COOKIE, '/', null, self::secure(), true, Cookie::SAMESITE_LAX);
        $response->headers->clearCookie(self::CSRF_COOKIE, '/', null, self::secure(), false, Cookie::SAMESITE_LAX);
    }
}

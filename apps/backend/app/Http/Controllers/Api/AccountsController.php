<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\AuthToken;
use App\Models\Session;
use App\Models\User;
use App\Services\Mail;
use App\Services\Settings;
use App\Support\Audit;
use App\Support\AuthContext;
use App\Support\Crypto;
use App\Support\Password;
use App\Support\Sessions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Account self-service (modules/auth/accounts.ts): forgotten password (admins: a link; manufacturers: a 6-digit
 * code), password reset and (admins) e-mail address change. Never reveals whether an address has an account.
 */
class AccountsController extends Controller
{
    private const TTL = ['PASSWORD_RESET' => 3600, 'EMAIL_CHANGE' => 86400];

    private const CODE_MINUTES = 10;

    private const CODE_ATTEMPTS = 5;

    private const CODE_PURPOSE = 'PASSWORD_RESET_CODE';

    /** A single-use token (only its hash is stored); earlier unused tokens for the same purpose are revoked. */
    public static function issueToken(string $userId, string $purpose, ?array $payload = null): string
    {
        $raw = Crypto::randomToken();
        AuthToken::where('user_id', $userId)->where('purpose', $purpose)->whereNull('used_at')->update(['used_at' => now()]);
        AuthToken::create(['user_id' => $userId, 'purpose' => $purpose, 'token_hash' => Crypto::sha256($raw), 'expires_at' => now()->addSeconds(self::TTL[$purpose]), 'payload' => $payload]);

        return $raw;
    }

    /** Consumes a token atomically; a uniform error for unknown, used or expired tokens. */
    private static function consumeToken(string $raw, string $purpose): string
    {
        $t = AuthToken::where('token_hash', Crypto::sha256($raw))->first();
        $invalid = new ApiError(400, 'TOKEN_INVALID', 'This link is invalid or has expired. Request a new one.');
        if (! $t || $t->purpose !== $purpose || $t->used_at || $t->expires_at->lt(now())) {
            throw $invalid;
        }
        if (! AuthToken::whereKey($t->id)->whereNull('used_at')->update(['used_at' => now()])) {
            throw $invalid;
        }

        return $t->user_id;
    }

    private static function newPasswordRule(): array
    {
        return ['required', 'string', 'max:200', function ($a, $v, $fail) {
            if ($p = Password::problem((string) $v)) {
                $fail($p);
            }
        }];
    }

    public function forgot(Request $request): JsonResponse
    {
        $b = $request->validate(['email' => ['required', 'email', 'max:200']]);
        $user = User::where('email', mb_strtolower($b['email']))->first();
        // Admins only: manufacturers reset their password with a code.
        if ($user && $user->type === 'ADMIN' && $user->is_active && ! $user->deleted_at) {
            $token = self::issueToken($user->id, 'PASSWORD_RESET');
            Mail::queue($user->email, 'auth.password_reset', $user->locale, ['name' => $user->name, 'actionUrl' => config('fermeditech.web_origin')."/admin/reset-password?token={$token}"], 'user', $user->id);
        }

        return response()->json(['ok' => true]);
    }

    private static function activeManufacturer(string $email): ?User
    {
        return User::where('email', mb_strtolower($email))->where('type', 'MANUFACTURER')->where('is_active', true)->whereNull('deleted_at')->whereNotNull('manufacturer_id')->first();
    }

    /** A customer-portal account of an active customer organisation. */
    private static function activeCustomer(string $email): ?User
    {
        $user = User::where('email', mb_strtolower($email))->where('type', 'CUSTOMER')->where('is_active', true)->whereNull('deleted_at')->first();

        return $user && \App\Services\CustomerPortal::membership($user) ? $user : null;
    }

    private static function codeInvalid(): ApiError
    {
        return new ApiError(400, 'CODE_INVALID', 'This code is wrong or has expired.', [['path' => 'code', 'message' => 'This code is wrong or has expired.']]);
    }

    /** Sends a 6-digit code to a manufacturer's address. Same answer for unknown addresses. */
    public function manufacturerForgot(Request $request): JsonResponse
    {
        return self::sendCode($request, fn (string $email) => self::activeManufacturer($email), 'auth.password_code');
    }

    /** The same for customer-portal accounts (own e-mail text). */
    public function customerForgot(Request $request): JsonResponse
    {
        return self::sendCode($request, fn (string $email) => self::activeCustomer($email), 'customer.password_code', 'en'); // customer-portal e-mails are always in English
    }

    private static function sendCode(Request $request, callable $find, string $template, ?string $locale = null): JsonResponse
    {
        $b = $request->validate(['email' => ['required', 'email', 'max:200'], 'locale' => ['sometimes', Rule::in(['nl', 'en'])]]);
        if ($user = $find($b['email'])) {
            $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
            $salt = Crypto::randomToken(16);
            DB::transaction(function () use ($user, $salt, $code) {
                AuthToken::where('user_id', $user->id)->where('purpose', self::CODE_PURPOSE)->whereNull('used_at')->update(['used_at' => now()]); // one valid code at a time
                AuthToken::create(['user_id' => $user->id, 'purpose' => self::CODE_PURPOSE, 'token_hash' => Crypto::sha256("{$salt}:{$code}"), 'payload' => ['salt' => $salt, 'attempts' => 0], 'expires_at' => now()->addMinutes(self::CODE_MINUTES)]);
            });
            Mail::queue($user->email, $template, $locale ?? $b['locale'] ?? 'nl', ['name' => $user->name, 'code' => $code, 'minutes' => (string) self::CODE_MINUTES], 'user', $user->id, immediate: true);
        }

        return response()->json(['ok' => true]);
    }

    /** Checks the code; a correct one is exchanged for a short-lived reset token. */
    public function verifyCode(Request $request): JsonResponse
    {
        return self::checkCode($request, fn (string $email) => self::activeManufacturer($email));
    }

    public function customerVerifyCode(Request $request): JsonResponse
    {
        return self::checkCode($request, fn (string $email) => self::activeCustomer($email));
    }

    private static function checkCode(Request $request, callable $find): JsonResponse
    {
        $b = $request->validate(['email' => ['required', 'email', 'max:200'], 'code' => ['required', 'string', 'regex:/^\s*\d{6}\s*$/']], ['code.*' => 'Enter the 6-digit code']);
        $code = trim($b['code']);
        $user = $find($b['email']);
        $t = $user ? AuthToken::where('user_id', $user->id)->where('purpose', self::CODE_PURPOSE)->whereNull('used_at')->where('expires_at', '>', now())->orderByDesc('created_at')->first() : null;
        if (! $user || ! $t) {
            throw self::codeInvalid();
        }
        $p = (array) ($t->payload ?? []);
        if (empty($p['salt']) || ! Crypto::safeEqual(Crypto::sha256("{$p['salt']}:{$code}"), $t->token_hash)) {
            $attempts = (int) ($p['attempts'] ?? 0) + 1;
            // Too many wrong tries: the code stops working and a new one must be requested.
            $t->forceFill(array_merge(['payload' => array_merge($p, ['attempts' => $attempts])], $attempts >= self::CODE_ATTEMPTS ? ['used_at' => now()] : []))->save();
            throw self::codeInvalid();
        }
        if (! AuthToken::whereKey($t->id)->whereNull('used_at')->update(['used_at' => now()])) {
            throw self::codeInvalid();
        }

        return response()->json(['token' => self::issueToken($user->id, 'PASSWORD_RESET')]);
    }

    public function reset(Request $request): JsonResponse
    {
        $b = $request->validate(['token' => ['required', 'string', 'min:20', 'max:100'], 'password' => self::newPasswordRule()]);
        $hash = Password::hash($b['password']);
        $userId = DB::transaction(function () use ($b, $hash) {
            $id = self::consumeToken($b['token'], 'PASSWORD_RESET');
            // Following the link proves control of the mailbox, so it also verifies the address.
            User::whereKey($id)->first()->forceFill(['password_hash' => $hash, 'failed_login_count' => 0, 'locked_until' => null, 'email_verified_at' => now()])->save();
            Session::where('user_id', $id)->delete(); // sign out everywhere
            \App\Models\CustomerProfile::forgetPassword($id); // a customer chose their own password: the admin's copy no longer works

            return $id;
        });
        $response = response()->json(['ok' => true]);
        if (AuthContext::of($request)?->user->id === $userId) {
            Sessions::destroy($request, $response);
        }
        Audit::log($request, 'user.password_reset', 'user', $userId);

        return $response;
    }

    public function changeEmail(Request $request): JsonResponse
    {
        $a = AuthContext::of($request);
        if ($a->user->type !== 'ADMIN') {
            throw new ApiError(403, 'FORBIDDEN', 'Ask Fermeditech to change your e-mail address');
        }
        $b = $request->validate(['newEmail' => ['required', 'email', 'max:200'], 'password' => ['required', 'string', 'max:200']], ['newEmail.*' => 'Enter a valid e-mail address']);
        $email = mb_strtolower($b['newEmail']);
        $user = User::findOrFail($a->user->id);
        if (! Password::verify($user->password_hash, $b['password'])) {
            throw new ApiError(401, 'INVALID_CREDENTIALS', 'Your password is incorrect', [['path' => 'password', 'message' => 'Your password is incorrect']]);
        }
        if ($email === $user->email) {
            throw new ApiError(400, 'SAME_EMAIL', 'This is already your e-mail address', [['path' => 'newEmail', 'message' => 'This is already your e-mail address']]);
        }
        if (User::where('email', $email)->exists()) {
            throw new ApiError(409, 'EMAIL_IN_USE', 'This e-mail address is already in use', [['path' => 'newEmail', 'message' => 'This e-mail address is already in use']]);
        }
        $token = self::issueToken($user->id, 'EMAIL_CHANGE', ['newEmail' => $email]);
        Mail::queue($email, 'auth.email_change', $user->locale, ['name' => $user->name, 'newEmail' => $email, 'actionUrl' => config('fermeditech.web_origin')."/admin/confirm-email?token={$token}"], 'user', $user->id);
        Audit::log($request, 'user.email_change_requested', 'user', $user->id);

        return response()->json(['ok' => true]);
    }

    public function confirmEmail(Request $request): JsonResponse
    {
        $b = $request->validate(['token' => ['required', 'string', 'min:20', 'max:100']]);
        $t = AuthToken::where('token_hash', Crypto::sha256($b['token']))->first();
        $newEmail = ((array) ($t?->payload ?? []))['newEmail'] ?? null;
        if (! $t || ! $newEmail) {
            throw new ApiError(400, 'TOKEN_INVALID', 'This link is invalid or has expired. Request a new one.');
        }
        $before = DB::transaction(function () use ($b, $newEmail) {
            $userId = self::consumeToken($b['token'], 'EMAIL_CHANGE');
            if (User::where('email', $newEmail)->exists()) {
                throw new ApiError(409, 'EMAIL_TAKEN', 'This e-mail address is already used by another account.');
            }
            $u = User::findOrFail($userId);
            $before = clone $u;
            $u->forceFill(['email' => $newEmail, 'email_verified_at' => now()])->save();
            Session::where('user_id', $userId)->delete(); // sign in again with the new address

            return $before;
        });
        $phone = ((array) (Settings::get('business.contact') ?? []))['customerServicePhone'] ?? '';
        Mail::queue($before->email, 'auth.email_changed', $before->locale, ['name' => $before->name, 'newEmail' => $newEmail, 'supportPhone' => (string) $phone], 'user', $before->id);
        $response = response()->json(['ok' => true]);
        if (AuthContext::of($request)?->user->id === $before->id) {
            Sessions::destroy($request, $response);
        }
        Audit::log($request, 'user.email_changed', 'user', $before->id, ['from' => $before->email, 'to' => $newEmail]);

        return $response;
    }
}

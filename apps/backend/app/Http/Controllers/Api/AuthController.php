<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\Session;
use App\Models\User;
use App\Support\Audit;
use App\Support\AuthContext;
use App\Support\Captcha;
use App\Support\Crypto;
use App\Support\Password;
use App\Support\Sessions;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use PragmaRX\Google2FA\Google2FA;

/** /api/auth: sign-in, sign-out, the signed-in account, two-factor authentication and password change. */
class AuthController extends Controller
{
    private const MAX_FAILURES = 5;

    private const LOCK_MINUTES = 15;

    /** A dummy hash so unknown e-mail addresses take as long as wrong passwords. */
    private const DUMMY_HASH = '$argon2id$v=19$m=65536,t=3,p=1$SWNyVkcxRElnVktWNzNseg$s+5FOe6EutDv54QvS6E4TYjsoOIcRIhdoQdODaJhc88';

    public function captcha(): JsonResponse
    {
        return response()->json(Captcha::issue());
    }

    public function login(Request $request): JsonResponse
    {
        $b = $request->validate([
            'email' => ['required', 'email', 'max:200'],
            'password' => ['required', 'string', 'max:200'],
            'captcha' => ['sometimes', 'array'],
            'captcha.token' => ['required_with:captcha', 'string', 'max:300'],
            'captcha.answer' => ['required_with:captcha', 'string', 'max:10'],
            // Which sign-in page is used: an account signs in only on its own page (admin / manufacturer).
            'area' => ['sometimes', 'in:admin,manufacturer,customer'],
        ]);
        $area = $b['area'] ?? 'admin';
        // A wrong answer is reported as such (the visitor gets a new sum). A missing captcha fails below with the
        // same message as a wrong password, so it reveals nothing.
        $captchaOk = isset($b['captcha']) && Captcha::verify($b['captcha']['token'], $b['captcha']['answer']);
        if (isset($b['captcha']) && ! $captchaOk) {
            throw new ApiError(400, 'CAPTCHA_INVALID', 'The answer to the sum is not correct. Please try the new sum.');
        }
        $invalid = new ApiError(401, 'INVALID_CREDENTIALS', 'Email address or password is incorrect');
        $user = User::where('email', mb_strtolower($b['email']))->first();
        if (! $user || ! $user->is_active || $user->deleted_at) {
            Password::verify(self::DUMMY_HASH, $b['password']);
            throw $invalid;
        }
        if ($user->locked_until && $user->locked_until->isFuture()) {
            throw new ApiError(429, 'ACCOUNT_LOCKED', 'Too many failed attempts. Try again later.');
        }
        $rightArea = match ($area) {
            'manufacturer' => $user->type === 'MANUFACTURER' && $user->manufacturer_id,
            'customer' => \App\Services\CustomerPortal::membership($user) !== null,
            default => $user->type === 'ADMIN',
        };
        if (! Password::verify($user->password_hash, $b['password']) || ! $captchaOk || ! $rightArea) {
            $failures = $user->failed_login_count + 1;
            $locked = $failures >= self::MAX_FAILURES;
            $user->forceFill([
                'failed_login_count' => $locked ? 0 : $failures,
                'locked_until' => $locked ? now()->addMinutes(self::LOCK_MINUTES) : null,
            ])->save();
            throw $invalid;
        }
        $user->forceFill(['failed_login_count' => 0, 'locked_until' => null, 'last_login_at' => now()])->save();

        $requiresMfa = AuthContext::adminMfaRequired($user->type);
        $response = response()->json([]);
        // Session fixation: always a fresh session on sign-in.
        if (AuthContext::of($request)) {
            Sessions::destroy($request, $response);
        }
        $csrf = Sessions::create($request, $response, $user);

        return $response->setData([
            'csrf' => $csrf,
            'mfa' => ! $requiresMfa ? 'NOT_REQUIRED' : ($user->mfa_enabled_at ? 'REQUIRED' : 'SETUP_REQUIRED'),
        ]);
    }

    public function logout(Request $request): Response
    {
        $response = response()->noContent();
        Sessions::destroy($request, $response);

        return $response;
    }

    public function me(Request $request): JsonResponse
    {
        $a = AuthContext::of($request);
        if (! $a) {
            return response()->json(['user' => null]);
        }

        return response()->json([
            'user' => $a->userPayload(),
            'csrf' => $a->session->csrf_secret,
            'permissions' => $a->permissions,
            'mfa' => ['required' => $a->requiresMfa, 'enabled' => $a->mfaEnabled(), 'passed' => (bool) $a->session->mfa_passed],
        ]);
    }

    /** Starts TOTP enrolment. The secret is stored encrypted and only activated after a correct code. */
    public function mfaSetup(Request $request): JsonResponse
    {
        $a = AuthContext::of($request);
        if ($a->mfaEnabled()) {
            throw new ApiError(409, 'MFA_ALREADY_ENABLED', 'Two-factor authentication is already enabled');
        }
        $g = new Google2FA;
        $secret = $g->generateSecretKey(32);
        $a->user->forceFill(['mfa_secret_enc' => Crypto::encrypt($secret)])->save();
        $uri = $g->getQRCodeUrl('Fermeditech', $a->user->email, $secret);
        $svg = (new Writer(new ImageRenderer(new RendererStyle(220, 1), new SvgImageBackEnd)))->writeString($uri);

        return response()->json([
            'otpauthUri' => $uri,
            'qrDataUrl' => 'data:image/svg+xml;base64,'.base64_encode($svg),
            'secret' => $secret,
        ]);
    }

    public function mfaVerify(Request $request): JsonResponse
    {
        $b = $request->validate(['code' => ['required', 'regex:/^\d{6}$/']], ['code.regex' => 'Enter the 6-digit code', 'code.required' => 'Enter the 6-digit code']);
        $a = AuthContext::of($request);
        $user = User::findOrFail($a->user->id);
        if (! $user->mfa_secret_enc) {
            throw new ApiError(400, 'MFA_NOT_STARTED', 'Start two-factor setup first');
        }
        // window 1 = the previous, current and next 30-second code (as before).
        if (! (new Google2FA)->verifyKey(Crypto::decrypt($user->mfa_secret_enc), $b['code'], 1)) {
            throw new ApiError(401, 'MFA_INVALID', 'The code is incorrect or has expired');
        }
        $enrolling = ! $user->mfa_enabled_at;
        DB::transaction(function () use ($enrolling, $user, $a) {
            if ($enrolling) {
                $user->forceFill(['mfa_enabled_at' => now()])->save();
            }
            Session::whereKey($a->session->id)->update(['mfa_passed' => true]);
        });
        if ($enrolling) {
            Audit::log($request, 'user.mfa_enabled', 'user', $user->id);
        }

        return response()->json(['ok' => true]);
    }

    public function changePassword(Request $request): JsonResponse
    {
        $b = $request->validate([
            'currentPassword' => ['required', 'string'],
            'newPassword' => ['required', 'string', 'max:200', function ($attr, $value, $fail) {
                if ($problem = Password::problem((string) $value)) {
                    $fail($problem);
                }
            }],
        ]);
        $a = AuthContext::of($request);
        $user = User::findOrFail($a->user->id);
        if (! Password::verify($user->password_hash, $b['currentPassword'])) {
            throw new ApiError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect', [['path' => 'currentPassword', 'message' => 'Current password is incorrect']]);
        }
        if ($b['newPassword'] === $b['currentPassword']) {
            throw new ApiError(400, 'SAME_PASSWORD', 'Choose a password that differs from your current one', [['path' => 'newPassword', 'message' => 'Choose a password that differs from your current one']]);
        }
        DB::transaction(function () use ($user, $b, $a) {
            $user->forceFill(['password_hash' => Password::hash($b['newPassword'])])->save();
            if ($user->type === 'CUSTOMER') {
                \App\Models\CustomerProfile::forgetPassword($user->id); // the admin's copy no longer works
            }
            // Sign out every other session.
            Session::where('user_id', $user->id)->whereKeyNot($a->session->id)->delete();
        });
        Audit::log($request, 'user.password_changed', 'user', $user->id);

        return response()->json(['ok' => true]);
    }
}

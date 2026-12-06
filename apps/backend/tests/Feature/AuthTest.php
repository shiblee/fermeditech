<?php

namespace Tests\Feature;

use App\Models\Session;
use App\Support\Crypto;
use App\Support\Password;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class AuthTest extends TestCase
{
    public function test_health(): void
    {
        $this->getJson('/api/health')->assertOk()->assertExactJson(['status' => 'ok']);
    }

    public function test_values_written_by_the_nodejs_version_stay_readable(): void
    {
        // Made by apps/api with APP_ENCRYPTION_KEY = 64 zeros.
        $this->assertSame('JBSWY3DPEHPK3PXP', Crypto::decrypt('1D/dWv9gb7NDSWYbkKsu2o/3r5RcDDzAVEDp0RjGG497nQuAYIKjIc2EDxE='));
        $nodeHash = '$argon2id$v=19$m=65536,t=3,p=4$AK+7GG8M2SeIN0ilyOkQSQ$8SwGWGXBEWSHmy7PwuXCNEMX2MPpVNh9rgg8GGQvTlE';
        $this->assertTrue(Password::verify($nodeHash, 'Node-Made-Pass-1!'));
        $this->assertFalse(Password::verify($nodeHash, 'wrong'));
    }

    public function test_sign_in_me_and_sign_out(): void
    {
        $user = $this->makeUser();
        $res = $this->signIn($user)->assertOk()->assertJson(['mfa' => 'NOT_REQUIRED']);
        $this->assertTrue($res->getCookie('ft_sid', false)->isHttpOnly());
        $this->assertFalse($res->getCookie('ft_csrf', false)->isHttpOnly());
        $this->assertSame(Crypto::sha256($this->sessionCookies['ft_sid']), Session::first()->id, 'only the hash is stored');

        $me = $this->api('GET', '/api/auth/me')->assertOk();
        $me->assertJsonPath('user.email', $user->email)->assertJsonPath('user.type', 'ADMIN')->assertJsonPath('csrf', $this->csrf);
        $this->assertCount(32 * 13, $me->json('permissions'));

        $this->api('POST', '/api/auth/logout')->assertNoContent();
        $this->assertSame(0, Session::count());
        $this->api('GET', '/api/auth/me')->assertExactJson(['user' => null]);
    }

    public function test_captcha_is_required_and_single_use(): void
    {
        $user = $this->makeUser();
        $this->api('POST', '/api/auth/login', ['email' => $user->email, 'password' => 'Correct-Horse-9!'])
            ->assertStatus(401)->assertJsonPath('error.code', 'INVALID_CREDENTIALS');
        $c = $this->captcha();
        $this->api('POST', '/api/auth/login', ['email' => $user->email, 'password' => 'Correct-Horse-9!', 'captcha' => ['token' => $c['token'], 'answer' => '99']])
            ->assertStatus(400)->assertJsonPath('error.code', 'CAPTCHA_INVALID');
        $c = $this->captcha();
        $this->api('POST', '/api/auth/login', ['email' => $user->email, 'password' => 'Correct-Horse-9!', 'captcha' => $c])->assertOk();
        $this->api('POST', '/api/auth/login', ['email' => $user->email, 'password' => 'Correct-Horse-9!', 'captcha' => $c])
            ->assertStatus(400)->assertJsonPath('error.code', 'CAPTCHA_INVALID');
    }

    public function test_account_locks_after_five_failures(): void
    {
        $user = $this->makeUser();
        for ($i = 0; $i < 5; $i++) {
            $this->signIn($user, 'Wrong-Password-1!')->assertStatus(401);
        }
        $this->signIn($user)->assertStatus(429)->assertJsonPath('error.code', 'ACCOUNT_LOCKED');
    }

    public function test_accounts_sign_in_only_on_their_own_page(): void
    {
        $admin = $this->makeUser();
        $this->signIn($admin, area: 'manufacturer')->assertStatus(401);
        $this->signIn($admin, area: 'admin')->assertOk();
    }

    public function test_state_changes_need_the_csrf_token_and_the_right_origin(): void
    {
        $this->signIn($this->makeUser());
        $this->api('POST', '/api/auth/password', ['currentPassword' => 'x', 'newPassword' => 'y'], ['X-CSRF-Token' => 'wrong'])
            ->assertStatus(403)->assertJsonPath('error.code', 'CSRF');
        $this->api('POST', '/api/auth/logout', [], ['Origin' => 'https://evil.example'])
            ->assertStatus(403)->assertJsonPath('error.code', 'BAD_ORIGIN');
    }

    public function test_admin_idle_timeout(): void
    {
        $this->signIn($this->makeUser());
        Session::query()->update(['last_seen_at' => now()->subMinutes(31)]);
        $this->api('GET', '/api/auth/me')->assertExactJson(['user' => null]);
        $this->assertSame(0, Session::count());
    }

    public function test_password_change(): void
    {
        $user = $this->makeUser();
        $this->signIn($user);
        $other = Session::create(['id' => Crypto::sha256('other'), 'user_id' => $user->id, 'csrf_secret' => 'x', 'expires_at' => now()->addHour(), 'last_seen_at' => now()]);

        $this->api('POST', '/api/auth/password', ['currentPassword' => 'Correct-Horse-9!', 'newPassword' => 'short'])
            ->assertStatus(400)->assertJsonPath('error.details.0.message', 'Use at least 12 characters');
        $this->api('POST', '/api/auth/password', ['currentPassword' => 'Wrong-Horse-9!', 'newPassword' => 'Another-Horse-9!'])
            ->assertStatus(401)->assertJsonPath('error.details.0.path', 'currentPassword');
        $this->api('POST', '/api/auth/password', ['currentPassword' => 'Correct-Horse-9!', 'newPassword' => 'Another-Horse-9!'])->assertOk();

        $this->assertTrue(Password::verify($user->fresh()->password_hash, 'Another-Horse-9!'));
        $this->assertNull(Session::find($other->id), 'other sessions are signed out');
        $this->assertSame(1, Session::count());
    }

    public function test_two_factor_setup_and_verify(): void
    {
        config(['fermeditech.admin_mfa_required' => true]);
        $user = $this->makeUser();
        $this->signIn($user)->assertJson(['mfa' => 'SETUP_REQUIRED']);

        $setup = $this->api('POST', '/api/auth/mfa/setup')->assertOk();
        $this->assertStringStartsWith('data:image/svg+xml;base64,', $setup->json('qrDataUrl'));
        $this->assertStringStartsWith('otpauth://totp/', $setup->json('otpauthUri'));
        $this->assertSame($setup->json('secret'), Crypto::decrypt($user->fresh()->mfa_secret_enc), 'stored encrypted');

        $this->api('POST', '/api/auth/mfa/verify', ['code' => '000000'])->assertStatus(401)->assertJsonPath('error.code', 'MFA_INVALID');
        $code = (new Google2FA)->getCurrentOtp($setup->json('secret'));
        $this->api('POST', '/api/auth/mfa/verify', ['code' => $code])->assertOk();
        $this->api('GET', '/api/auth/me')->assertJsonPath('mfa', ['required' => true, 'enabled' => true, 'passed' => true]);
        $this->api('POST', '/api/auth/mfa/setup')->assertStatus(409);
    }
}

<?php

namespace Tests;

use App\Models\User;
use App\Support\Password;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

abstract class TestCase extends BaseTestCase
{
    use RefreshDatabase;

    /** Cookies of the signed-in session, sent with every following request. */
    protected array $sessionCookies = [];

    protected string $csrf = '';

    protected function makeUser(array $attrs = []): User
    {
        return User::create(array_merge([
            'email' => 'admin-'.Str::random(6).'@test.local',
            'password_hash' => Password::hash('Correct-Horse-9!'),
            'type' => 'ADMIN',
            'name' => 'Test Admin',
            'locale' => 'nl',
            'is_active' => true,
        ], $attrs));
    }

    /** A captcha token with its correct answer. */
    protected function captcha(): array
    {
        $c = $this->getJson('/api/auth/captcha')->json();
        [$a, $b] = array_map('intval', explode(' + ', $c['question']));

        return ['token' => $c['token'], 'answer' => (string) ($a + $b)];
    }

    protected function api(string $method, string $uri, array $data = [], array $headers = []): TestResponse
    {
        $headers = array_merge(['Origin' => config('fermeditech.web_origin'), 'Accept' => 'application/json'], $this->csrf ? ['X-CSRF-Token' => $this->csrf] : [], $headers);

        return $this->withCredentials()->withUnencryptedCookies($this->sessionCookies)->json($method, $uri, $data, $headers);
    }

    protected function signIn(User $user, string $password = 'Correct-Horse-9!', string $area = 'admin'): TestResponse
    {
        $res = $this->api('POST', '/api/auth/login', ['email' => $user->email, 'password' => $password, 'captcha' => $this->captcha(), 'area' => $area]);
        if ($res->status() === 200) {
            $this->sessionCookies = ['ft_sid' => $res->getCookie('ft_sid', false)->getValue()];
            $this->csrf = $res->json('csrf');
        }

        return $res;
    }
}

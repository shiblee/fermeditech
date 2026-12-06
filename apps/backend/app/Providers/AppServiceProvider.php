<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        // Brute-force protection per IP. RATE_LIMITS=off only for the contract test run (test/contract.sh),
        // which signs in far more often than a person would.
        $limit = fn (int $max, int $minutes) => fn (Request $r) => env('RATE_LIMITS') === 'off'
            ? Limit::none()
            : Limit::perMinutes($minutes, $max)->by($r->ip());
        RateLimiter::for('login', $limit(20, 15));
        RateLimiter::for('mfa', $limit(10, 15));
        // Public forms: 5 per 10 minutes, with the message the website shows.
        $form = fn (string $message) => fn (Request $r) => env('RATE_LIMITS') === 'off'
            ? Limit::none()
            : Limit::perMinutes(10, 5)->by($r->ip())->response(fn () => response()->json(['error' => ['code' => 'RATE_LIMITED', 'message' => $message]], 429));
        RateLimiter::for('inquiries', $form('Too many messages. Please try again later or call us.'));
        RateLimiter::for('requests', $form('Too many requests. Please call us instead.'));
        // Account self-service: per 15 minutes.
        $accounts = fn (int $max) => fn (Request $r) => env('RATE_LIMITS') === 'off'
            ? Limit::none()
            : Limit::perMinutes(15, $max)->by($r->ip())->response(fn () => response()->json(['error' => ['code' => 'RATE_LIMITED', 'message' => 'Too many attempts. Please try again later.']], 429));
        RateLimiter::for('accounts5', $accounts(5));
        RateLimiter::for('accounts10', $accounts(10));
        RateLimiter::for('accounts15', $accounts(15));
        RateLimiter::for('ai', fn (Request $r) => env('RATE_LIMITS') === 'off'
            ? Limit::none()
            : Limit::perMinute(10)->by($r->ip())->response(fn () => response()->json(['error' => ['code' => 'RATE_LIMITED', 'message' => 'Too many AI requests. Please wait a minute.']], 429)));
    }
}

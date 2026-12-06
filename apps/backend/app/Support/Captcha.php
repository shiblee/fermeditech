<?php

namespace App\Support;

use Illuminate\Support\Facades\Cache;

/**
 * Arithmetic captcha ("2 + 2 = ?") for the sign-in pages. The token carries only an HMAC of the answer
 * (never the numbers), expires after 10 minutes and can be used once.
 */
final class Captcha
{
    private const TTL_SECONDS = 600;

    private static function key(): string
    {
        return hash_hmac('sha256', 'captcha-v1', (string) config('fermeditech.encryption_key'), true);
    }

    private static function sign(int $answer, string $nonce, int $exp): string
    {
        return rtrim(strtr(base64_encode(hash_hmac('sha256', "{$answer}.{$nonce}.{$exp}", self::key(), true)), '+/', '-_'), '=');
    }

    /** @return array{question: string, token: string} */
    public static function issue(): array
    {
        $a = random_int(1, 9);
        $b = random_int(1, 9);
        $nonce = Crypto::randomToken(12);
        $exp = (int) floor(microtime(true) * 1000) + self::TTL_SECONDS * 1000;

        return ['question' => "{$a} + {$b}", 'token' => "{$nonce}.{$exp}.".self::sign($a + $b, $nonce, $exp)];
    }

    /** True once per token for the right answer. */
    public static function verify(?string $token, ?string $answer): bool
    {
        $parts = explode('.', (string) $token);
        if (count($parts) !== 3) {
            return false;
        }
        [$nonce, $expRaw, $mac] = $parts;
        $exp = (int) $expRaw;
        $value = trim((string) $answer);
        if ($nonce === '' || $mac === '' || $exp < microtime(true) * 1000 || ! preg_match('/^-?\d+$/', $value)) {
            return false;
        }
        if (! hash_equals(self::sign((int) $value, $nonce, $exp), $mac)) {
            return false;
        }

        // Single use: remember the nonce until the token would have expired anyway.
        return Cache::add('captcha:'.$nonce, 1, self::TTL_SECONDS);
    }
}

<?php

namespace App\Support;

use RuntimeException;

/**
 * Same formats as the Node.js version, so stored values stay readable:
 * - encrypt/decrypt: AES-256-GCM, base64(iv[12] | tag[16] | ciphertext)
 * - randomToken: base64url of random bytes; sha256: lowercase hex
 */
final class Crypto
{
    private static function key(): string
    {
        $hex = (string) config('fermeditech.encryption_key');
        if (! preg_match('/^[0-9a-f]{64}$/i', $hex)) {
            throw new RuntimeException('APP_ENCRYPTION_KEY must be 64 hex characters');
        }

        return hex2bin($hex);
    }

    public static function encrypt(string $plain): string
    {
        $iv = random_bytes(12);
        $tag = '';
        $data = openssl_encrypt($plain, 'aes-256-gcm', self::key(), OPENSSL_RAW_DATA, $iv, $tag, '', 16);

        return base64_encode($iv.$tag.$data);
    }

    public static function decrypt(string $payload): string
    {
        $buf = base64_decode($payload, true);
        if ($buf === false || strlen($buf) < 28) {
            throw new RuntimeException('Invalid encrypted value');
        }
        $plain = openssl_decrypt(substr($buf, 28), 'aes-256-gcm', self::key(), OPENSSL_RAW_DATA, substr($buf, 0, 12), substr($buf, 12, 16));
        if ($plain === false) {
            throw new RuntimeException('Could not decrypt value');
        }

        return $plain;
    }

    public static function randomToken(int $bytes = 32): string
    {
        return rtrim(strtr(base64_encode(random_bytes($bytes)), '+/', '-_'), '=');
    }

    public static function sha256(string $value): string
    {
        return hash('sha256', $value);
    }

    public static function safeEqual(string $a, string $b): bool
    {
        return strlen($a) === strlen($b) && hash_equals($a, $b);
    }
}

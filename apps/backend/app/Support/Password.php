<?php

namespace App\Support;

/**
 * Argon2id password hashes, compatible with the hashes the Node.js version stored
 * ($argon2id$v=19$m=65536,t=3,p=4$…). Uses PHP's password_* functions, or libsodium where PHP was built
 * without Argon2 support (common on shared hosting).
 */
final class Password
{
    public const MIN_LENGTH = 12;

    public static function hash(string $password): string
    {
        if (defined('PASSWORD_ARGON2ID')) {
            return password_hash($password, PASSWORD_ARGON2ID, ['memory_cost' => 65536, 'time_cost' => 3, 'threads' => 1]);
        }

        return sodium_crypto_pwhash_str($password, 3, 65536 * 1024);
    }

    public static function verify(string $hash, string $password): bool
    {
        if (! str_starts_with($hash, '$argon2')) {
            return false;
        }
        if (defined('PASSWORD_ARGON2ID')) {
            return password_verify($password, $hash);
        }

        return sodium_crypto_pwhash_str_verify($hash, $password);
    }

    /**
     * Rules every new password must meet (same as packages/shared/src/password.ts): returns the first
     * problem as a message, or null when the password is accepted.
     */
    public static function problem(string $p): ?string
    {
        return match (true) {
            mb_strlen($p) < self::MIN_LENGTH => 'Use at least '.self::MIN_LENGTH.' characters',
            ! preg_match('/\p{Ll}/u', $p) => 'Use at least one lowercase letter',
            ! preg_match('/\p{Lu}/u', $p) => 'Use at least one capital letter',
            ! preg_match('/\p{Nd}/u', $p) => 'Use at least one number',
            ! preg_match('/[^\p{L}\p{Nd}\s]/u', $p) => 'Use at least one special character, such as ! ? # or -',
            default => null,
        };
    }
}

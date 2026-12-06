<?php

namespace App\Services;

use App\Exceptions\ApiError;
use App\Support\Crypto;
use RuntimeException;

/**
 * File storage on this server's disk (core/storage.ts, local driver): public files under STORAGE_DIR/public,
 * served at /media/<key>; private files under STORAGE_DIR/private, only through short-lived signed links.
 * Keys are random (never user-supplied); they are still validated.
 */
final class Storage
{
    private const KEY = '/^[A-Za-z0-9_-]+(\.[a-z0-9]+)?$/';

    public const CONTENT_TYPES = ['pdf' => 'application/pdf', 'json' => 'application/json', 'jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'avif' => 'image/avif', 'gif' => 'image/gif', 'svg' => 'image/svg+xml'];

    public static function validKey(string $key): bool
    {
        return (bool) preg_match(self::KEY, $key);
    }

    private static function checkKey(string $key): string
    {
        if (! self::validKey($key)) {
            throw new RuntimeException('Invalid storage key');
        }

        return $key;
    }

    public static function dir(string $visibility): string
    {
        return rtrim((string) config('fermeditech.storage_dir'), '/').'/'.($visibility === 'PUBLIC' ? 'public' : 'private');
    }

    public static function path(string $visibility, string $key): string
    {
        return self::dir($visibility).'/'.self::checkKey($key);
    }

    public static function contentType(string $key): string
    {
        return self::CONTENT_TYPES[strtolower(pathinfo($key, PATHINFO_EXTENSION))] ?? 'application/octet-stream';
    }

    public static function put(string $visibility, string $key, string $data): void
    {
        $dir = self::dir($visibility);
        if (! is_dir($dir) && ! mkdir($dir, 0775, true) && ! is_dir($dir)) {
            throw new RuntimeException("Cannot create {$dir}");
        }
        $f = @fopen(self::path($visibility, $key), 'x'); // never overwrite
        if (! $f) {
            throw new RuntimeException('File already exists');
        }
        fwrite($f, $data);
        fclose($f);
    }

    public static function get(string $visibility, string $key): ?string
    {
        $p = self::path($visibility, $key);

        return is_file($p) ? file_get_contents($p) : null;
    }

    /** File contents; a 404 error when the file is missing. */
    public static function require(string $visibility, string $key): string
    {
        return self::get($visibility, $key) ?? throw new ApiError(404, 'FILE_MISSING', 'The file could not be found. It may have been removed under the retention policy.');
    }

    public static function delete(string $visibility, string $key): void
    {
        $p = self::path($visibility, $key);
        if (is_file($p)) {
            @unlink($p);
        }
    }

    public static function exists(string $visibility, string $key): bool
    {
        return is_file(self::path($visibility, $key));
    }

    public static function publicUrl(string $key): string
    {
        return "/media/{$key}";
    }

    /** A stored variant value (a key, or an older "/media/<key>" address) as its current address. */
    public static function variantUrl(string $value): string
    {
        if (str_starts_with($value, '/media/')) {
            return self::publicUrl(substr($value, 7));
        }

        return preg_match('#^https?://#', $value) ? $value : self::publicUrl($value);
    }

    /** Image variant addresses by name ("480", "960", "1600" WebP; "avif-480", … AVIF). */
    public static function variantUrls(string $visibility, mixed $variants): array
    {
        $out = [];
        foreach ((array) ($variants ?? []) as $k => $v) {
            $out[(string) $k] = $visibility === 'PUBLIC' ? self::variantUrl((string) $v) : self::signedUrl(preg_replace('#^/media/#', '', (string) $v));
        }

        return $out;
    }

    private static function sign(string $key, int $exp): string
    {
        return rtrim(strtr(base64_encode(hash_hmac('sha256', "{$key}:{$exp}", (string) config('fermeditech.encryption_key'), true)), '+/', '-_'), '=');
    }

    /** Signed, expiring link to a private file (default 5 minutes). */
    public static function signedUrl(string $key, int $ttlSeconds = 300): string
    {
        $exp = time() + $ttlSeconds;

        return "/api/files/{$key}?exp={$exp}&sig=".self::sign($key, $exp);
    }

    /** The key when the signature is valid and unexpired, otherwise null. */
    public static function verifySignedUrl(string $key, string $exp, string $sig): ?string
    {
        if (! self::validKey($key) || ! ctype_digit($exp) || (int) $exp < time()) {
            return null;
        }

        return Crypto::safeEqual(self::sign($key, (int) $exp), $sig) ? $key : null;
    }
}

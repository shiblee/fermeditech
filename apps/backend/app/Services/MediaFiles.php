<?php

namespace App\Services;

use App\Exceptions\ApiError;
use App\Models\Media;
use App\Support\Crypto;
use GdImage;

/**
 * Uploads (modules/media/routes.ts storeFile): the file type is found from its content, never its name; images
 * are re-encoded (strips EXIF/GPS data and hidden payloads) and get WebP versions at 480/960/1600 px (plus AVIF
 * where this server's PHP supports it). Every upload is scanned by ClamAV when CLAMAV_HOST is set.
 */
final class MediaFiles
{
    public const MAX_BYTES = 50 * 1024 * 1024;

    public const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

    private const WIDTHS = [480, 960, 1600];

    private const IMAGE_TYPES = [IMAGETYPE_JPEG => ['jpg', 'image/jpeg'], IMAGETYPE_PNG => ['png', 'image/png'], IMAGETYPE_WEBP => ['webp', 'image/webp'], IMAGETYPE_GIF => ['gif', 'image/gif']];

    /** Widths to generate: the standard sizes below the original (never upscaled); small images get one at their own width. */
    public static function variantWidths(?int $width): array
    {
        $ws = array_values(array_filter(self::WIDTHS, fn ($w) => ! $width || $w < $width));

        return $ws ?: ($width ? [$width] : []);
    }

    private static function sniff(string $buf): ?array
    {
        if (str_starts_with($buf, '%PDF-')) {
            return ['kind' => 'pdf', 'ext' => 'pdf', 'mime' => 'application/pdf'];
        }
        $info = @getimagesizefromstring($buf);
        if (! $info) {
            return null;
        }
        $types = self::IMAGE_TYPES + (defined('IMAGETYPE_AVIF') ? [IMAGETYPE_AVIF => ['avif', 'image/avif']] : []);
        $t = $types[$info[2]] ?? null;

        return $t ? ['kind' => 'image', 'ext' => $t[0], 'mime' => $t[1], 'width' => $info[0], 'height' => $info[1]] : null;
    }

    /** Scans with clamd (INSTREAM). Returns CLEAN, SKIPPED or throws; INFECTED is reported to the caller. */
    public static function scan(string $data): array
    {
        $host = (string) config('fermeditech.clamav_host');
        if ($host === '') {
            return ['status' => 'SKIPPED'];
        }
        $fail = new ApiError(503, 'SCANNER_UNAVAILABLE', 'Files cannot be checked for viruses right now. Please try again in a few minutes.');
        $s = @fsockopen($host, (int) config('fermeditech.clamav_port'), $errno, $errstr, 10);
        if (! $s) {
            report(new \RuntimeException("ClamAV unavailable: {$errstr}"));
            throw $fail;
        }
        stream_set_timeout($s, 30);
        fwrite($s, "zINSTREAM\0");
        foreach (str_split($data, 65536) as $chunk) {
            fwrite($s, pack('N', strlen($chunk)).$chunk);
        }
        fwrite($s, pack('N', 0));
        $reply = trim(str_replace("\0", '', stream_get_contents($s)));
        fclose($s);
        if (preg_match('/: OK$/', $reply)) {
            return ['status' => 'CLEAN'];
        }
        if (preg_match('/: (.+) FOUND$/', $reply, $m)) {
            return ['status' => 'INFECTED', 'signature' => $m[1]];
        }
        if (stripos($reply, 'size limit') !== false) {
            throw new ApiError(413, 'FILE_TOO_LARGE_TO_SCAN', 'This file is too large to be checked for viruses.');
        }
        throw $fail;
    }

    /** JPEG photos carry their rotation in EXIF; apply it before the EXIF data is dropped. */
    private static function orient(GdImage $img, string $buf, string $ext): GdImage
    {
        if ($ext !== 'jpg' || ! function_exists('exif_read_data')) {
            return $img;
        }
        $exif = @exif_read_data('data://image/jpeg;base64,'.base64_encode($buf));
        $angle = match ((int) ($exif['Orientation'] ?? 1)) { 3 => 180, 6 => -90, 8 => 90, default => 0 };

        return $angle ? (imagerotate($img, $angle, 0) ?: $img) : $img;
    }

    private static function encode(GdImage $img, string $format, int $quality): string
    {
        ob_start();
        match ($format) {
            'jpg' => imagejpeg($img, null, 88),
            'png' => imagepng($img, null, 6),
            'gif' => imagegif($img),
            'webp' => imagewebp($img, null, $quality),
            'avif' => imageavif($img, null, $quality, 6),
        };

        return (string) ob_get_clean();
    }

    private static function resize(GdImage $img, int $width): GdImage
    {
        $w = imagesx($img);
        $h = imagesy($img);
        $height = max(1, (int) round($h * $width / $w));
        $out = imagecreatetruecolor($width, $height);
        imagealphablending($out, false);
        imagesavealpha($out, true);
        imagecopyresampled($out, $img, 0, 0, 0, 0, $width, $height, $w, $h);

        return $out;
    }

    public static function store(string $buf, string $originalName, string $visibility, ?string $uploadedBy, array $extra = []): Media
    {
        $info = self::sniff($buf) ?? throw ApiError::badRequest('Only JPEG, PNG, WebP, AVIF, GIF images and PDF documents are allowed');
        if ($info['kind'] === 'image' && strlen($buf) > self::MAX_IMAGE_BYTES) {
            throw ApiError::badRequest('Images can be at most 15 MB');
        }
        // Scan the file as uploaded, before anything is stored or decoded further.
        $scan = self::scan($buf);
        if ($scan['status'] === 'INFECTED') {
            report(new \RuntimeException('Refused upload "'.mb_substr($originalName, 0, 100)."\": {$scan['signature']}"));
            throw new ApiError(422, 'FILE_INFECTED', 'This file contains malware and was not uploaded.');
        }
        $base = Crypto::randomToken(18);
        $stored = $buf;
        $variants = [];
        $width = $info['width'] ?? null;
        $height = $info['height'] ?? null;
        if ($info['kind'] === 'image' && ($img = @imagecreatefromstring($buf))) {
            imagesavealpha($img, true);
            $img = self::orient($img, $buf, $info['ext']);
            $width = imagesx($img);
            $height = imagesy($img);
            // Re-encode: strips EXIF/GPS metadata and any trailing payload.
            $stored = self::encode($img, $info['ext'], 82);
            if ($info['ext'] !== 'gif') {
                foreach (self::variantWidths($width) as $w) {
                    $resized = $w === $width ? $img : self::resize($img, $w);
                    Storage::put($visibility, "{$base}-{$w}.webp", self::encode($resized, 'webp', 78));
                    $variants[(string) $w] = "{$base}-{$w}.webp";
                    if (function_exists('imageavif')) {
                        Storage::put($visibility, "{$base}-{$w}.avif", self::encode($resized, 'avif', 55));
                        $variants["avif-{$w}"] = "{$base}-{$w}.avif";
                    }
                }
            }
        }
        $storageKey = "{$base}.{$info['ext']}";
        Storage::put($visibility, $storageKey, $stored);

        return Media::create([
            'visibility' => $visibility, 'storage_key' => $storageKey, 'original_name' => mb_substr($originalName, 0, 200), 'mime_type' => $info['mime'],
            'size_bytes' => strlen($stored), 'width' => $width, 'height' => $height, 'variants' => (object) $variants, 'checksum' => hash('sha256', $buf),
            'scan_status' => $scan['status'], 'alt_text' => (object) ($extra['altText'] ?? []), 'source_url' => $extra['sourceUrl'] ?? null, 'uploaded_by' => $uploadedBy,
        ]);
    }

    /** The media record as the admin API returns it (with addresses). */
    public static function present(Media $m): array
    {
        return array_merge($m->toApi(), [
            'url' => $m->visibility === 'PUBLIC' ? Storage::publicUrl($m->storage_key) : Storage::signedUrl($m->storage_key),
            'variants' => (object) Storage::variantUrls($m->visibility, $m->variants),
        ]);
    }
}

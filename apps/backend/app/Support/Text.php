<?php

namespace App\Support;

use Collator;

/** Locale-aware comparison (like JavaScript's localeCompare) and slugs (same as @fermeditech/shared slugify). */
final class Text
{
    /** @var array<string, Collator|null> */
    private static array $collators = [];

    public static function compare(string $a, string $b, ?string $locale = null): int
    {
        $locale ??= 'en';
        if (! array_key_exists($locale, self::$collators)) {
            self::$collators[$locale] = class_exists(Collator::class) ? new Collator($locale) : null;
        }
        $c = self::$collators[$locale];

        return $c ? (int) $c->compare($a, $b) : strcasecmp($a, $b);
    }

    public static function slugify(string $input): string
    {
        $s = class_exists(\Normalizer::class) ? \Normalizer::normalize($input, \Normalizer::FORM_KD) : $input;
        $s = preg_replace('/[\x{0300}-\x{036f}]/u', '', $s);
        $s = mb_strtolower($s);
        $s = preg_replace('/[^a-z0-9]+/', '-', $s);

        return trim($s, '-');
    }

    public const SLUG_PATTERN = '/^$|^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/';

    public const FLAT_SLUG_PATTERN = '/^[a-z0-9]+(?:-[a-z0-9]+)*$/';

    /** Localized route segments (packages/shared i18n ROUTE_SEGMENTS). */
    public const ROUTE_SEGMENTS = [
        'products' => ['nl' => 'producten', 'en' => 'products'],
        'manuals' => ['nl' => 'handleidingen', 'en' => 'manuals'],
        'search' => ['nl' => 'zoeken', 'en' => 'search'],
    ];
}

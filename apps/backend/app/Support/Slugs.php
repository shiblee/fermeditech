<?php

namespace App\Support;

/** A web address made from a name, with -2, -3… when taken. Made once and then kept (core/slug.ts). */
final class Slugs
{
    /** @param callable(string): bool $isTaken */
    public static function free(string $text, callable $isTaken): string
    {
        $root = Text::slugify($text) ?: 'item';
        $slug = $root;
        for ($n = 2; $isTaken($slug); $n++) {
            $slug = "{$root}-{$n}";
        }

        return $slug;
    }
}

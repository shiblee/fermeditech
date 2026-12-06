<?php

namespace App\Services;

use App\Models\TranslationString;

/** Interface texts (translation_strings): "namespace.key" => text, falling back to the default language. */
final class Translations
{
    public static function bundle(string $locale): array
    {
        $fallback = Languages::defaultCode();
        $rows = TranslationString::whereIn('locale', [$locale, $fallback])->get();
        $out = [];
        foreach ($rows->where('locale', $fallback) as $r) {
            $out["{$r->namespace}.{$r->key}"] = $r->value;
        }
        foreach ($rows->where('locale', $locale) as $r) {
            if ($r->value !== null && $r->value !== '') {
                $out["{$r->namespace}.{$r->key}"] = $r->value;
            }
        }

        return $out;
    }
}

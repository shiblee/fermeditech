<?php

namespace App\Services;

use App\Exceptions\ApiError;
use App\Models\Language;
use Illuminate\Support\Collection;

/** Website languages (languages table), cached for the request. */
final class Languages
{
    private static ?Collection $rows = null;

    public static function all(): Collection
    {
        return self::$rows ??= Language::orderBy('sort_order')->get();
    }

    public static function forget(): void
    {
        self::$rows = null;
    }

    /** @return list<string> */
    public static function enabledCodes(bool $includeDisabled = false): array
    {
        return self::all()->filter(fn ($l) => $includeDisabled || $l->is_enabled)->pluck('code')->values()->all();
    }

    public static function defaultCode(): string
    {
        return self::all()->firstWhere('is_default', true)?->code ?? 'nl';
    }

    /** The ?locale value, which must be an enabled language. */
    public static function require(mixed $value): string
    {
        $locale = is_string($value) ? $value : '';
        if (strlen($locale) > 10 || ! in_array($locale, self::enabledCodes(), true)) {
            throw ApiError::badRequest('Unknown language');
        }

        return $locale;
    }

    public static function publicList(): array
    {
        return self::all()->filter(fn ($l) => $l->is_enabled)->map(fn ($l) => ['code' => $l->code, 'locale' => $l->locale, 'name' => $l->name])->values()->all();
    }
}

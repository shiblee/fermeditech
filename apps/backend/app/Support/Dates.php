<?php

namespace App\Support;

use DateTimeInterface;
use IntlDateFormatter;
use Locale;

/** Dates and country names as the Node.js version wrote them in e-mails (Intl). */
final class Dates
{
    /** "6 december 2026" / "6 December 2026" */
    public static function long(DateTimeInterface $d, string $lang, string $tz = 'UTC'): string
    {
        return (new IntlDateFormatter($lang === 'en' ? 'en_GB' : 'nl_NL', IntlDateFormatter::NONE, IntlDateFormatter::NONE, $tz, null, 'd MMMM y'))->format($d);
    }

    /** "maandag 7 december 2026" / "Monday 7 December 2026" */
    public static function weekdayLong(DateTimeInterface $d, string $lang, string $tz = 'Europe/Amsterdam'): string
    {
        return (new IntlDateFormatter($lang === 'en' ? 'en_GB' : 'nl_NL', IntlDateFormatter::NONE, IntlDateFormatter::NONE, $tz, null, 'EEEE d MMMM y'))->format($d);
    }

    /** "09:30" */
    public static function time(DateTimeInterface $d, string $tz = 'Europe/Amsterdam'): string
    {
        return (new IntlDateFormatter('nl_NL', IntlDateFormatter::NONE, IntlDateFormatter::NONE, $tz, null, 'HH:mm'))->format($d);
    }

    public static function country(?string $code, string $lang): string
    {
        if (! $code) {
            return '';
        }
        $name = Locale::getDisplayRegion('-'.strtoupper($code), $lang);

        return $name && $name !== strtoupper($code) ? $name : strtoupper($code);
    }
}

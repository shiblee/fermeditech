<?php

namespace App\Support;

/** Spam protection for public forms: the honeypot field must stay empty and the form must have been open 3 s. */
final class FormGuard
{
    public static function isSpam(array $body): bool
    {
        $startedAt = (int) ($body['startedAt'] ?? 0);

        return ! empty($body['website']) || (int) floor(microtime(true) * 1000) - $startedAt < 3000;
    }

    /** "phone": digits, spaces, + - and brackets. */
    public const PHONE = 'regex:/^[+0-9 ()-]*$/';
}

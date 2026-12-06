<?php

namespace App\Support;

/** The person who sent a request: each request keeps its own copy of the sender's details (core/contact.ts). */
final class Contact
{
    /** { name, email, phone } as the admin API returns it. */
    public static function of(object $r): array
    {
        return ['name' => $r->contact_name, 'email' => $r->contact_email ?? '', 'phone' => $r->contact_phone ?? null];
    }

    /** Search on the sender's name and e-mail address (adds orWhere clauses). */
    public static function search($query, string $q): void
    {
        $query->orWhere('contact_name', 'like', "%{$q}%")->orWhere('contact_email', 'like', "%{$q}%");
    }

    /** Salutation: the sender's name, unless only the e-mail address is known. */
    public static function greeting(object $r): string
    {
        return $r->contact_name && $r->contact_name !== $r->contact_email ? $r->contact_name : '';
    }
}

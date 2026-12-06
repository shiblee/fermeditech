<?php

namespace App\Services;

use App\Models\HolidayRequest;
use App\Models\ServiceDestination;
use App\Support\Dates;

/**
 * Holiday oxygen delivery (modules/holiday/service.ts). Health-related data is stored only with consent (sending
 * the form), kept to a minimum and given a retention date.
 */
final class Holiday
{
    public const RETENTION_DAYS_AFTER_TRAVEL = 365;

    public const EQUIPMENT_TYPES = ['STATIONARY_CONCENTRATOR', 'PORTABLE_CONCENTRATOR', 'CYLINDERS', 'LIQUID_OXYGEN', 'OTHER'];

    public const ACCOMMODATION_TYPES = ['HOTEL', 'HOLIDAY_HOME', 'CAMPSITE', 'CRUISE', 'FAMILY', 'OTHER'];

    public const STATUS = [
        'SUBMITTED' => ['nl' => 'Aanvraag ontvangen', 'en' => 'Request received'],
        'UNDER_REVIEW' => ['nl' => 'Wordt beoordeeld', 'en' => 'Being reviewed'],
        'SCHEDULED' => ['nl' => 'Ingepland', 'en' => 'Scheduled'],
        'IN_PROGRESS' => ['nl' => 'In behandeling', 'en' => 'In progress'],
        'CLOSED' => ['nl' => 'Gesloten', 'en' => 'Closed'],
        'REQUIREMENTS_REVIEW' => ['nl' => 'Wordt beoordeeld', 'en' => 'Being reviewed'],
        'AVAILABILITY_CONFIRMED' => ['nl' => 'Levering mogelijk', 'en' => 'Delivery possible'],
        'QUOTATION' => ['nl' => 'Offerte verstuurd', 'en' => 'Quotation sent'],
        'ACCEPTED' => ['nl' => 'Offerte geaccepteerd', 'en' => 'Quotation accepted'],
        'EQUIPMENT_RESERVED' => ['nl' => 'Apparatuur gereserveerd', 'en' => 'Equipment reserved'],
        'DELIVERY_SCHEDULED' => ['nl' => 'Levering ingepland', 'en' => 'Delivery scheduled'],
        'DELIVERED' => ['nl' => 'Geleverd', 'en' => 'Delivered'],
        'COLLECTION' => ['nl' => 'Ophalen ingepland', 'en' => 'Collection planned'],
        'COMPLETED' => ['nl' => 'Afgerond', 'en' => 'Completed'],
        'DECLINED' => ['nl' => 'Niet mogelijk', 'en' => 'Not possible'],
        'CANCELLED' => ['nl' => 'Geannuleerd', 'en' => 'Cancelled'],
    ];

    /** A region entry wins over the country entry; missing (or no country) = not covered. */
    public static function coverage(?string $country, ?string $region = null): array
    {
        if (! $country) {
            return ['destination' => null, 'covered' => false, 'leadTimeDays' => null];
        }
        $rows = ServiceDestination::where('country', strtoupper($country))->get();
        $d = ($region ? $rows->first(fn ($r) => $r->region !== null && mb_strtolower($r->region) === mb_strtolower($region)) : null) ?? $rows->first(fn ($r) => ! $r->region);

        return ['destination' => $d, 'covered' => (bool) $d?->is_covered, 'leadTimeDays' => $d?->lead_time_days];
    }

    public static function notify(HolidayRequest $h, string $template, string $status, string $note, string $key): void
    {
        $lang = $h->locale === 'en' ? 'en' : 'nl';
        $country = Dates::country($h->destination_country, $lang);
        $contact = (array) (Settings::get('business.contact') ?? []);
        Mail::queue($h->contact_email, $template, $lang, [
            'name' => $h->contact_name, 'reference' => $h->reference,
            'destination' => implode(', ', array_filter([$h->destination_city, $country])) ?: ($lang === 'en' ? 'to be confirmed' : 'nog te bevestigen'),
            'period' => Dates::long($h->travel_from, $lang).' – '.Dates::long($h->travel_to, $lang),
            'statusLabel' => (self::STATUS[$status] ?? ['nl' => $status, 'en' => $status])[$lang], 'note' => $note,
            'holidayPhone' => (string) ($contact['holidayPhone'] ?? ''),
        ], 'holiday', $h->id, $key);
    }
}

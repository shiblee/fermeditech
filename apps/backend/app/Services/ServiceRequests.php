<?php

namespace App\Services;

use App\Models\ServiceRequest;
use App\Models\ServiceStatusHistory;
use App\Support\Dates;
use DateTimeInterface;

/** Service requests: maintenance, repair, installation, inspection and 24/7 breakdowns (modules/services/service.ts). */
final class ServiceRequests
{
    public const TYPES = ['MAINTENANCE', 'REPAIR', 'BREAKDOWN', 'INSTALLATION', 'INSPECTION'];

    public const CLOSED_STATUSES = ['COMPLETED', 'CLOSED', 'CANCELLED', 'RESOLVED'];

    public const TYPE_LABEL = [
        'MAINTENANCE' => ['nl' => 'onderhoud', 'en' => 'maintenance'],
        'REPAIR' => ['nl' => 'reparatie', 'en' => 'repair'],
        'BREAKDOWN' => ['nl' => 'een storing', 'en' => 'a breakdown'],
        'INSTALLATION' => ['nl' => 'installatie', 'en' => 'installation'],
        'INSPECTION' => ['nl' => 'keuring', 'en' => 'inspection'],
    ];

    /** Status names the sender sees in e-mails. */
    public const CUSTOMER_STATUS = [
        'SUBMITTED' => ['nl' => 'Ontvangen', 'en' => 'Received'],
        'UNDER_REVIEW' => ['nl' => 'In behandeling', 'en' => 'Being reviewed'],
        'QUOTATION' => ['nl' => 'Offerte in voorbereiding', 'en' => 'Quotation being prepared'],
        'CUSTOMER_APPROVAL' => ['nl' => 'Wacht op uw akkoord', 'en' => 'Waiting for your approval'],
        'SCHEDULED' => ['nl' => 'Ingepland', 'en' => 'Scheduled'],
        'RESCHEDULED' => ['nl' => 'Wordt opnieuw ingepland', 'en' => 'Being rescheduled'],
        'TECHNICIAN_ASSIGNED' => ['nl' => 'Monteur toegewezen', 'en' => 'Technician assigned'],
        'IN_PROGRESS' => ['nl' => 'In uitvoering', 'en' => 'In progress'],
        'QUALITY_CHECK' => ['nl' => 'Eindcontrole', 'en' => 'Final check'],
        'COMPLETED' => ['nl' => 'Afgerond', 'en' => 'Completed'],
        'CLOSED' => ['nl' => 'Gesloten', 'en' => 'Closed'],
        'REOPENED' => ['nl' => 'Heropend', 'en' => 'Reopened'],
        'CANCELLED' => ['nl' => 'Geannuleerd', 'en' => 'Cancelled'],
        'ASSESSED' => ['nl' => 'Beoordeeld', 'en' => 'Assessed'],
        'DISPATCHED' => ['nl' => 'Monteur onderweg', 'en' => 'Technician on the way'],
        'ON_SITE' => ['nl' => 'Monteur ter plaatse', 'en' => 'Technician on site'],
        'REPLACEMENT_ALLOCATED' => ['nl' => 'Vervangend apparaat geregeld', 'en' => 'Replacement device arranged'],
        'ESCALATED' => ['nl' => 'Opgeschaald', 'en' => 'Escalated'],
        'RESOLVED' => ['nl' => 'Opgelost', 'en' => 'Resolved'],
    ];

    public static function statusLabel(string $status, string $locale): string
    {
        return (self::CUSTOMER_STATUS[$status] ?? ['nl' => $status, 'en' => $status])[$locale === 'en' ? 'en' : 'nl'];
    }

    /** Creates a request with its first history entry. Call inside a transaction. */
    public static function create(array $r): ServiceRequest
    {
        $sr = ServiceRequest::create([
            'reference' => References::next($r['type'] === 'BREAKDOWN' ? 'BRK' : 'SRV'),
            'type' => $r['type'], 'status' => 'SUBMITTED', 'priority' => $r['priority'] ?? ($r['type'] === 'BREAKDOWN' ? 'HIGH' : 'NORMAL'),
            'contact_name' => $r['contactName'], 'contact_email' => $r['contactEmail'], 'contact_phone' => $r['contactPhone'],
            'manufacturer_name' => $r['manufacturerName'], 'model_name' => $r['modelName'], 'serial_number' => $r['serialNumber'],
            'issue_description' => $r['issueDescription'], 'service_location' => $r['serviceLocation'], 'preferred_date' => $r['preferredDate'], 'locale' => $r['locale'],
        ]);
        ServiceStatusHistory::create(['service_request_id' => $sr->id, 'from_status' => null, 'to_status' => 'SUBMITTED', 'note' => "Received via {$r['source']}", 'is_internal' => false, 'actor_id' => $r['actorId']]);

        return $sr;
    }

    private static function lang(ServiceRequest $sr): string
    {
        return $sr->locale === 'en' ? 'en' : 'nl';
    }

    public static function notifyReceived(ServiceRequest $sr): void
    {
        $lang = self::lang($sr);
        $contact = (array) (Settings::get('business.contact') ?? []);
        $device = implode(' ', array_filter([$sr->manufacturer_name, $sr->model_name, $sr->serial_number ? "({$sr->serial_number})" : ''])) ?: '—';
        Mail::queue($sr->contact_email, 'service.received', $lang, [
            'name' => $sr->contact_name, 'reference' => $sr->reference, 'typeLabel' => self::TYPE_LABEL[$sr->type][$lang],
            'deviceName' => $device, 'emergencyPhone' => (string) ($contact['emergencyPhone'] ?? ''),
        ], 'service_request', $sr->id, "service:{$sr->id}:received");
    }

    public static function notifyUpdate(ServiceRequest $sr, string $status, string $note, string $key): void
    {
        $lang = self::lang($sr);
        Mail::queue($sr->contact_email, 'service.update', $lang, ['name' => $sr->contact_name, 'reference' => $sr->reference, 'statusLabel' => self::statusLabel($status, $lang), 'note' => $note], 'service_request', $sr->id, $key);
    }

    public static function notifyAppointment(ServiceRequest $sr, DateTimeInterface $startsAt, DateTimeInterface $endsAt, string $note, string $key): void
    {
        $lang = self::lang($sr);
        $when = Dates::weekdayLong($startsAt, $lang).', '.Dates::time($startsAt).'–'.Dates::time($endsAt);
        $loc = (array) ($sr->service_location ?? []);
        $address = implode(', ', array_filter([$loc['street'] ?? '', implode(' ', array_filter([$loc['postalCode'] ?? '', $loc['city'] ?? '']))])) ?: '—';
        Mail::queue($sr->contact_email, 'service.appointment', $lang, ['name' => $sr->contact_name, 'reference' => $sr->reference, 'when' => $when, 'address' => $address, 'note' => $note], 'service_request', $sr->id, $key);
    }
}

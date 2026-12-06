<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\ConsentRecord;
use App\Models\HolidayRequest;
use App\Models\HolidayStatusHistory;
use App\Models\Inquiry;
use App\Models\Manufacturer;
use App\Models\Media;
use App\Models\ServiceDestination;
use App\Services\Catalogue;
use App\Services\Holiday;
use App\Services\Languages;
use App\Services\Mail;
use App\Services\References;
use App\Services\ServiceRequests;
use App\Services\Settings;
use App\Support\FormGuard;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Public forms (no account needed): contact/advice, service and breakdown requests, holiday oxygen; partner logos. */
class PublicFormsController extends Controller
{
    private static function str(array $b, string $k): string
    {
        return trim((string) ($b[$k] ?? ''));
    }

    /** Validates like $request->validate(), and reports a missing name together with the other field errors. */
    private static function validateWithName(Request $request, array $rules, array $messages = []): array
    {
        $v = \Illuminate\Support\Facades\Validator::make($request->all(), $rules, $messages);
        $v->after(function ($v) use ($request) {
            $name = trim((string) $request->input('name', '')).trim((string) $request->input('firstName', '')).trim((string) $request->input('lastName', ''));
            if ($name === '') {
                $v->errors()->add('name', 'Enter your name');
            }
        });

        return $v->validate();
    }

    private static function locale(?string $l): string
    {
        return in_array($l, Languages::enabledCodes(), true) ? $l : 'nl';
    }

    /** POST /api/public/inquiries: contact form and the other website request forms. */
    public function inquiry(Request $request): JsonResponse
    {
        $b = $request->validate([
            'type' => ['sometimes', Rule::in(['CONTACT', 'PRODUCT_INFO', 'SALES_QUOTE', 'RENTAL', 'MAINTENANCE', 'TRAINING', 'CONSULTATION'])],
            'name' => ['sometimes', 'nullable', 'string', 'max:160'],
            'firstName' => ['sometimes', 'nullable', 'string', 'max:80'],
            'lastName' => ['sometimes', 'nullable', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:200'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:40', FormGuard::PHONE],
            'organization' => ['sometimes', 'nullable', 'string', 'max:160'],
            'address' => ['sometimes', 'nullable', 'string', 'max:200'],
            'postalCode' => ['sometimes', 'nullable', 'string', 'max:12'],
            'subject' => ['required', 'string', 'max:200'],
            'message' => ['required', 'string', 'min:5', 'max:2000'],
            'productId' => ['sometimes', 'nullable', 'uuid'],
            'privacyAck' => ['sometimes', 'boolean'],
            'locale' => ['required', 'string', 'max:10'],
            'source' => ['sometimes', 'nullable', 'string', 'max:200'],
            'website' => ['sometimes', 'nullable', 'string', 'max:500'],
            'startedAt' => ['required', 'integer'],
        ], [
            'email.*' => 'Enter a valid e-mail address', 'subject.required' => 'Enter a subject', 'message.required' => 'Enter your message',
            'message.min' => 'Enter at least 5 characters', 'phone.regex' => 'Enter a valid phone number',
        ]);
        if (FormGuard::isSpam($b)) {
            // Treated as spam but answered like a success, so bots learn nothing.
            return response()->json(['reference' => null], 201);
        }
        $locale = self::locale($b['locale']);
        $firstName = self::str($b, 'firstName');
        $lastName = self::str($b, 'lastName');
        $fullName = self::str($b, 'name') ?: implode(' ', array_filter([$firstName, $lastName]));
        $email = trim($b['email']);
        $address = self::str($b, 'address');
        $postal = self::str($b, 'postalCode');
        $phone = self::str($b, 'phone');
        $inquiry = DB::transaction(fn () => Inquiry::create([
            'reference' => References::next('INQ'), 'type' => $b['type'] ?? 'CONTACT', 'source' => self::str($b, 'source') ?: 'contact', 'status' => 'NEW',
            'contact_name' => $fullName ?: $email, 'contact_email' => mb_strtolower($email), 'contact_phone' => $phone ?: null,
            'contact_address' => $address || $postal ? (object) array_filter(['street' => $address ?: null, 'postalCode' => $postal ?: null]) : null,
            'subject' => trim($b['subject']), 'message' => trim($b['message']), 'product_id' => $b['productId'] ?? null, 'locale' => $locale,
            'privacy_ack_at' => now(), // submission time; the privacy statement is linked in the site footer
            'payload' => ['name' => $fullName, 'firstName' => $firstName, 'lastName' => $lastName, 'phone' => $phone, 'organization' => self::str($b, 'organization'), 'address' => $address, 'postalCode' => $postal],
        ]));
        // Acknowledgement. The message itself is not repeated, so the form cannot send arbitrary text to someone else.
        $contact = (array) (Settings::get('business.contact') ?? []);
        Mail::queue($email, 'inquiry.received', $locale, [
            'name' => $fullName ?: ($locale === 'nl' ? 'heer/mevrouw' : 'Sir or Madam'), 'reference' => $inquiry->reference, 'subject' => trim($b['subject']),
            'supportPhone' => (string) ($contact['customerServicePhone'] ?? ''), 'emergencyPhone' => (string) ($contact['emergencyPhone'] ?? ''),
        ], 'inquiry', $inquiry->id, "inquiry.received:{$inquiry->id}");

        return response()->json(['reference' => $inquiry->reference], 201);
    }

    /** POST /api/public/service-requests: maintenance, repair, installation, inspection or breakdown. */
    public function serviceRequest(Request $request): JsonResponse
    {
        $b = self::validateWithName($request, [
            'type' => ['required', Rule::in(ServiceRequests::TYPES)],
            'name' => ['sometimes', 'nullable', 'string', 'max:160'],
            'firstName' => ['sometimes', 'nullable', 'string', 'max:80'],
            'lastName' => ['sometimes', 'nullable', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:200'],
            'phone' => ['required', 'string', 'min:6', 'max:40', FormGuard::PHONE],
            'organization' => ['sometimes', 'nullable', 'string', 'max:160'],
            'street' => ['required', 'string', 'max:160'],
            'postalCode' => ['required', 'string', 'min:4', 'max:12'],
            'city' => ['required', 'string', 'max:80'],
            'manufacturerName' => ['sometimes', 'nullable', 'string', 'max:120'],
            'modelName' => ['sometimes', 'nullable', 'string', 'max:160'],
            'serialNumber' => ['sometimes', 'nullable', 'string', 'max:80'],
            'issueDescription' => ['required', 'string', 'min:5', 'max:2000'],
            'preferredDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'locale' => ['required', 'string', 'max:10'],
            'privacyAck' => ['sometimes', 'boolean'],
            'website' => ['sometimes', 'nullable', 'string', 'max:500'],
            'startedAt' => ['required', 'integer'],
        ], [
            'email.*' => 'Enter a valid e-mail address', 'phone.required' => 'Enter a phone number so the technician can reach you',
            'phone.min' => 'Enter a phone number so the technician can reach you', 'phone.regex' => 'Enter a valid phone number',
            'street.required' => 'Enter the address where the device is', 'postalCode.*' => 'Enter the postal code', 'city.required' => 'Enter the city',
            'issueDescription.*' => 'Describe the problem or the work needed',
        ]);
        $name = self::str($b, 'name') ?: implode(' ', array_filter([self::str($b, 'firstName'), self::str($b, 'lastName')]));
        if (FormGuard::isSpam($b)) {
            return response()->json(['reference' => null], 201);
        }
        $preferred = self::str($b, 'preferredDate');
        if ($preferred !== '' && $preferred < now()->utc()->format('Y-m-d')) {
            throw ValidationException::withMessages(['preferredDate' => 'Choose a date in the future']);
        }
        $phone = self::str($b, 'phone');
        $sr = DB::transaction(fn () => ServiceRequests::create([
            'type' => $b['type'], 'contactName' => $name, 'contactEmail' => mb_strtolower(trim($b['email'])), 'contactPhone' => $phone ?: null,
            'manufacturerName' => self::str($b, 'manufacturerName') ?: null, 'modelName' => self::str($b, 'modelName') ?: null, 'serialNumber' => self::str($b, 'serialNumber') ?: null,
            'issueDescription' => trim($b['issueDescription']),
            'serviceLocation' => ['name' => $name, 'organization' => self::str($b, 'organization'), 'street' => self::str($b, 'street'), 'postalCode' => self::str($b, 'postalCode'), 'city' => self::str($b, 'city'), 'phone' => $phone],
            'preferredDate' => $b['type'] === 'BREAKDOWN' || $preferred === '' ? null : Carbon::parse($preferred, 'UTC'),
            'locale' => self::locale($b['locale']), 'actorId' => null, 'source' => 'website',
        ]));
        ServiceRequests::notifyReceived($sr);

        return response()->json(['reference' => $sr->reference], 201);
    }

    /** GET /api/public/holiday/destinations */
    public function destinations(Request $request): JsonResponse
    {
        $locale = $request->query('locale') === 'en' ? 'en' : 'nl';
        $rows = ServiceDestination::orderBy('country')->orderBy('region')->get();

        return response()->json(['items' => $rows->map(fn ($d) => [
            'country' => $d->country, 'region' => $d->region, 'isCovered' => $d->is_covered, 'leadTimeDays' => $d->lead_time_days, 'note' => ((array) ($d->notes ?? []))[$locale] ?? '',
        ])->values()->all()])->header('Cache-Control', 'public, max-age=300');
    }

    /** POST /api/public/holiday: oxygen on holiday. */
    public function holiday(Request $request): JsonResponse
    {
        if (! (((array) (Settings::get('features') ?? []))['holidayDelivery'] ?? false)) {
            throw new ApiError(403, 'FEATURE_DISABLED', 'Online holiday requests are not available. Please call us.');
        }
        $b = self::validateWithName($request, [
            'destinationCountry' => ['sometimes', 'nullable', 'string', 'size:2'],
            'destinationRegion' => ['sometimes', 'nullable', 'string', 'max:80'],
            'destinationCity' => ['sometimes', 'nullable', 'string', 'max:120'],
            'accommodationName' => ['sometimes', 'nullable', 'string', 'max:160'],
            'street' => ['sometimes', 'nullable', 'string', 'max:160'],
            'postalCode' => ['sometimes', 'nullable', 'string', 'max:20'],
            'accommodationPhone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'accommodationType' => ['sometimes', Rule::in(Holiday::ACCOMMODATION_TYPES)],
            'travelFrom' => ['required', 'date_format:Y-m-d'],
            'travelTo' => ['required', 'date_format:Y-m-d'],
            'arrivalTime' => ['sometimes', 'nullable', 'string', 'max:20'],
            'departureTime' => ['sometimes', 'nullable', 'string', 'max:20'],
            'isFlying' => ['sometimes', 'boolean'],
            'equipment' => ['sometimes', 'array', 'max:10'],
            'equipment.*.type' => ['required', Rule::in(Holiday::EQUIPMENT_TYPES)],
            'equipment.*.quantity' => ['required', 'integer', 'min:1', 'max:20'],
            'equipment.*.note' => ['sometimes', 'nullable', 'string', 'max:300'],
            'flowRate' => ['sometimes', 'nullable', 'string', 'max:40'],
            'existingDevice' => ['sometimes', 'nullable', 'string', 'max:200'],
            'hcpConfirmed' => ['sometimes', 'boolean'],
            'healthDataConsent' => ['sometimes', 'boolean'],
            'notes' => ['required', 'string', 'min:5', 'max:2000'],
            'organization' => ['sometimes', 'nullable', 'string', 'max:200'],
            'name' => ['sometimes', 'nullable', 'string', 'max:160'],
            'firstName' => ['sometimes', 'nullable', 'string', 'max:80'],
            'lastName' => ['sometimes', 'nullable', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:200'],
            'phone' => ['required', 'string', 'min:6', 'max:40', FormGuard::PHONE],
            'locale' => ['required', 'string', 'max:10'],
            'privacyAck' => ['sometimes', 'boolean'],
            'website' => ['sometimes', 'nullable', 'string', 'max:500'],
            'startedAt' => ['required', 'integer'],
        ], ['notes.*' => 'Describe your request in at least 5 characters', 'email.*' => 'Enter a valid e-mail address', 'phone.required' => 'Enter a phone number', 'phone.min' => 'Enter a phone number']);
        $name = self::str($b, 'name') ?: implode(' ', array_filter([self::str($b, 'firstName'), self::str($b, 'lastName')]));
        if (! empty($b['website']) || (int) floor(microtime(true) * 1000) - (int) $b['startedAt'] < 5000) {
            return response()->json(['reference' => null], 201);
        }
        $from = $b['travelFrom'];
        $to = $b['travelTo'];
        if ($from < now()->utc()->format('Y-m-d')) {
            throw ValidationException::withMessages(['travelFrom' => 'The departure date must be in the future']);
        }
        if ($to < $from) {
            throw ValidationException::withMessages(['travelTo' => 'The return date must be on or after the departure date']);
        }
        $fromDate = Carbon::parse($from, 'UTC');
        $toDate = Carbon::parse($to, 'UTC');
        if ($fromDate->diffInDays($toDate) > 120) {
            throw ValidationException::withMessages(['travelTo' => 'Stays longer than 4 months are arranged separately; please call us']);
        }
        $country = strtoupper(self::str($b, 'destinationCountry'));
        $region = self::str($b, 'destinationRegion');
        $cov = Holiday::coverage($country ?: null, $region ?: null);
        $daysAhead = (int) floor(($fromDate->getTimestamp() - time()) / 86400);
        $now = now();
        $shortNotice = $cov['leadTimeDays'] && $daysAhead < $cov['leadTimeDays'];
        $equipment = array_map(fn ($e) => ['type' => $e['type'], 'quantity' => (int) $e['quantity'], 'note' => trim((string) ($e['note'] ?? ''))], $b['equipment'] ?? []);

        $h = DB::transaction(function () use ($b, $name, $country, $region, $fromDate, $toDate, $now, $cov, $shortNotice, $daysAhead, $equipment) {
            $created = HolidayRequest::create([
                'reference' => References::next('HOL'), 'contact_name' => $name, 'contact_email' => mb_strtolower(trim($b['email'])), 'contact_phone' => self::str($b, 'phone') ?: null, 'status' => 'SUBMITTED',
                'destination_country' => $country ?: null, 'destination_city' => self::str($b, 'destinationCity'),
                'destination_address' => ['region' => $region, 'accommodationName' => self::str($b, 'accommodationName'), 'street' => self::str($b, 'street'), 'postalCode' => self::str($b, 'postalCode'), 'phone' => self::str($b, 'accommodationPhone'), 'organization' => self::str($b, 'organization')],
                'accommodation_type' => $b['accommodationType'] ?? 'OTHER', 'travel_from' => $fromDate, 'travel_to' => $toDate,
                'arrival_time' => self::str($b, 'arrivalTime') ?: null, 'departure_time' => self::str($b, 'departureTime') ?: null, 'is_flying' => (bool) ($b['isFlying'] ?? false),
                'equipment' => ['items' => $equipment, 'flowRate' => self::str($b, 'flowRate')], 'existing_device' => self::str($b, 'existingDevice') ?: null, 'hcp_confirmed' => (bool) ($b['hcpConfirmed'] ?? false),
                'notes' => trim($b['notes']) ?: null, 'health_data_consent_at' => $now, 'privacy_ack_at' => $now, 'locale' => self::locale($b['locale']), 'source' => 'website',
                'retention_until' => $toDate->copy()->addDays(Holiday::RETENTION_DAYS_AFTER_TRAVEL),
            ]);
            HolidayStatusHistory::create(['request_id' => $created->id, 'to_status' => 'SUBMITTED', 'note' => 'Received via website', 'is_internal' => false]);
            if (! $cov['covered']) {
                HolidayStatusHistory::create(['request_id' => $created->id, 'to_status' => 'SUBMITTED', 'is_internal' => true,
                    'note' => $country ? 'Destination not in the standard delivery area: handle case by case' : 'No destination given: ask the customer where they are staying and whether we deliver there']);
            }
            if ($shortNotice) {
                HolidayStatusHistory::create(['request_id' => $created->id, 'to_status' => 'SUBMITTED', 'is_internal' => true, 'note' => "Short notice: {$daysAhead} days before departure (lead time {$cov['leadTimeDays']} days)"]);
            }

            return $created;
        });
        ConsentRecord::create(['subject_key' => "holiday:{$h->id}", 'purpose' => 'NECESSARY', 'granted' => true, 'policy_version' => 'holiday-health-data-art9']);
        Holiday::notify($h, 'holiday.received', 'SUBMITTED', '', "holiday:{$h->id}:received");

        return response()->json(['reference' => $h->reference, 'covered' => $cov['covered'], 'shortNotice' => (bool) $shortNotice], 201);
    }

    /** GET /api/public/partner-logos: active manufacturers with "show logo" on, alphabetically. */
    public function partnerLogos(Request $request): JsonResponse
    {
        $locale = is_string($request->query('locale')) ? $request->query('locale') : 'nl';
        $rows = Manufacturer::where('show_logo', true)->where('is_active', true)->whereNotNull('logo_id')->orderBy('name')->get();
        $media = Media::whereIn('id', $rows->pluck('logo_id'))->whereNull('deleted_at')->get()->keyBy('id');
        $items = [];
        foreach ($rows as $m) {
            if ($logo = $media->get($m->logo_id)) {
                $u = Catalogue::mediaUrls($logo, $locale);
                $items[] = ['id' => $m->id, 'name' => $m->name, 'logo' => ['url' => $u['url'], 'small' => $u['small'], 'width' => $u['width'], 'height' => $u['height']]];
            }
        }

        return response()->json(['items' => $items])->header('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
    }
}

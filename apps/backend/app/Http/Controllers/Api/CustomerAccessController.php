<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Exceptions\ApiError;
use App\Models\CustomerAccessRequest;
use App\Models\User;
use App\Services\Mail;
use App\Services\Settings;
use App\Support\FormGuard;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * POST /api/public/customer-access-requests: a care organisation asks for access to the customer portal. Nothing is
 * granted here: an admin approves or rejects the request (Admin → Customer requests).
 * One request per e-mail address, and none for an address that already has an account.
 */
class CustomerAccessController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $b = $request->validate([
            'organization' => ['required', 'string', 'min:2', 'max:200'],
            'branch' => ['sometimes', 'nullable', 'string', 'max:200'],
            'name' => ['required', 'string', 'min:2', 'max:200'],
            'email' => ['required', 'email', 'max:200'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:40', FormGuard::PHONE],
            'message' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'locale' => ['required', Rule::in(['nl', 'en'])],
            'website' => ['sometimes', 'nullable', 'string', 'max:500'],
            'startedAt' => ['required', 'integer'],
        ], [
            'organization.*' => 'Enter the name of your organisation', 'name.*' => 'Enter your name', 'email.*' => 'Enter a valid e-mail address',
            'phone.regex' => 'Enter a valid phone number',
        ]);
        if (FormGuard::isSpam($b)) {
            return response()->json(['ok' => true], 201); // answered like a success, so bots learn nothing
        }
        $email = mb_strtolower(trim($b['email']));
        $clean = fn (?string $v) => ($v = trim((string) $v)) === '' ? null : $v;
        // One registration per e-mail address: not for an address that already has an account, nor a second request.
        if (User::where('email', $email)->exists()) {
            throw self::taken('EMAIL_REGISTERED', 'This e-mail address already has an account');
        }
        if (CustomerAccessRequest::where('email', $email)->exists()) {
            throw self::taken('REQUEST_EXISTS', 'A request with this e-mail address has already been sent');
        }
        $r = new CustomerAccessRequest([
            'email' => $email, 'status' => 'PENDING',
            'organization_name' => trim($b['organization']), 'branch' => $clean($b['branch'] ?? null), 'name' => trim($b['name']),
            'phone' => $clean($b['phone'] ?? null), 'message' => $clean($b['message'] ?? null), 'locale' => $b['locale'],
        ]);
        try {
            $r->save();
        } catch (UniqueConstraintViolationException) { // the same address sent twice at the same moment
            throw self::taken('REQUEST_EXISTS', 'A request with this e-mail address has already been sent');
        }
        $contact = (array) (Settings::get('business.contact') ?? []);
        Mail::queue($email, 'customer.access_received', 'en', ['name' => $r->name, 'organization' => $r->organization_name,
            'supportPhone' => (string) ($contact['customerServicePhone'] ?? '')], 'customer_access_request', $r->id, "customer.access_received:{$r->id}");
        if ($staff = (string) ($contact['customerServiceEmail'] ?? '')) {
            Mail::queue($staff, 'customer.access_request', 'en', ['name' => $r->name, 'organization' => $r->organization_name, 'email' => $email,
                'actionUrl' => config('fermeditech.web_origin').'/admin/customer-requests'], 'customer_access_request', $r->id, "customer.access_request:{$r->id}");
        }

        return response()->json(['ok' => true], 201);
    }

    /** 409 on the e-mail field; the form shows its own text for the code. */
    private static function taken(string $code, string $message): ApiError
    {
        return new ApiError(409, $code, $message, [['path' => 'email', 'message' => $message]]);
    }
}

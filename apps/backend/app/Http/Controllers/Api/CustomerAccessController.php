<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CustomerAccessRequest;
use App\Services\Mail;
use App\Services\Settings;
use App\Support\FormGuard;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * POST /api/public/customer-access-requests: a care organisation asks for access to the customer portal. Nothing is
 * granted here: an admin approves or rejects the request (Admin → Customer portal).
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
        // One open request per address: a repeat updates it instead of adding another.
        $r = CustomerAccessRequest::where('email', $email)->where('status', 'PENDING')->first() ?? new CustomerAccessRequest(['email' => $email, 'status' => 'PENDING']);
        $isNew = ! $r->exists;
        $r->fill([
            'organization_name' => trim($b['organization']), 'branch' => $clean($b['branch'] ?? null), 'name' => trim($b['name']),
            'phone' => $clean($b['phone'] ?? null), 'message' => $clean($b['message'] ?? null), 'locale' => $b['locale'],
        ])->save();
        if ($isNew) {
            $contact = (array) (Settings::get('business.contact') ?? []);
            Mail::queue($email, 'customer.access_received', $b['locale'], ['name' => $r->name, 'organization' => $r->organization_name,
                'supportPhone' => (string) ($contact['customerServicePhone'] ?? '')], 'customer_access_request', $r->id, "customer.access_received:{$r->id}");
            if ($staff = (string) ($contact['customerServiceEmail'] ?? '')) {
                Mail::queue($staff, 'customer.access_request', 'nl', ['name' => $r->name, 'organization' => $r->organization_name, 'email' => $email,
                    'actionUrl' => config('fermeditech.web_origin').'/admin/customers'], 'customer_access_request', $r->id, "customer.access_request:{$r->id}");
            }
        }

        return response()->json(['ok' => true], 201);
    }
}

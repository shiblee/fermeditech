<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Http\Controllers\Site\CustomerAuthController;
use App\Models\CustomerAccessRequest;
use App\Models\CustomerFile;
use App\Models\CustomerLocation;
use App\Models\CustomerOrganization;
use App\Models\CustomerRepairJob;
use App\Models\CustomerUser;
use App\Models\Model;
use App\Models\Session;
use App\Models\User;
use App\Services\CustomerPortal;
use App\Services\Mail;
use App\Services\Settings;
use App\Services\Storage;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\Crypto;
use App\Support\Http;
use App\Support\Password;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

/**
 * Admin side of the customer portal (/api/admin/customers…): organisations, their branches, sign-in accounts,
 * repair jobs with devices and loan equipment, and their private files.
 */
class CustomersController extends Controller
{
    private const FILES = '/api/admin/customer-files';

    public const STATUSES = ['PLANNED', 'PICKED_UP', 'IN_REPAIR', 'DELIVERED'];

    private static function org(string $id): CustomerOrganization
    {
        Http::uuid($id);

        return CustomerOrganization::find($id) ?? throw ApiError::notFound('Customer');
    }

    private static function field(string $path, string $message, int $status = 400, string $code = 'VALIDATION_ERROR'): ApiError
    {
        return new ApiError($status, $code, $message, [['path' => $path, 'message' => $message]]);
    }

    private static function nullable(?string $v): ?string
    {
        $v = trim((string) $v);

        return $v === '' ? null : $v;
    }

    /* ───── organisations ───── */

    public function index(): JsonResponse
    {
        $rows = CustomerOrganization::withCount(['locations', 'members', 'jobs', 'jobs as open_invoices_count' => fn ($q) => $q->where('invoice_status', 'OPEN')])->orderBy('name')->get();

        return response()->json(['items' => $rows->map(fn ($o) => [
            'id' => $o->id, 'name' => $o->name, 'isActive' => $o->is_active, 'email' => $o->email ?? '', 'phone' => $o->phone ?? '',
            'locations' => $o->locations_count, 'users' => $o->members_count, 'jobs' => $o->jobs_count, 'openInvoices' => $o->open_invoices_count,
        ])->values()->all()]);
    }

    private static function orgInput(Request $request, ?CustomerOrganization $o): array
    {
        $b = $request->validate([
            'name' => ['required', 'string', 'min:1', 'max:200'],
            'email' => ['sometimes', 'nullable', 'email', 'max:200'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:60'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'isActive' => ['sometimes', 'boolean'],
            'logoFileId' => ['sometimes', 'nullable', 'uuid'],
            'loanTermsFileId' => ['sometimes', 'nullable', 'uuid'],
        ]);
        $name = trim($b['name']);
        if (CustomerOrganization::where('name', $name)->when($o, fn ($q) => $q->whereKeyNot($o->id))->exists()) {
            throw self::field('name', 'A customer with this name already exists', 409, 'NAME_IN_USE');
        }
        $data = ['name' => $name, 'email' => self::nullable($b['email'] ?? null), 'phone' => self::nullable($b['phone'] ?? null), 'notes' => self::nullable($b['notes'] ?? null),
            'is_active' => (bool) ($b['isActive'] ?? true)];
        if ($o) {
            $data['logo_file_id'] = CustomerPortal::assertFile($b['logoFileId'] ?? null, $o->id, 'logoFileId');
            $data['loan_terms_file_id'] = CustomerPortal::assertFile($b['loanTermsFileId'] ?? null, $o->id, 'loanTermsFileId');
        }

        return $data;
    }

    public function store(Request $request): JsonResponse
    {
        $o = CustomerOrganization::create(self::orgInput($request, null));
        Audit::log($request, 'customer.create', 'customer_organization', $o->id, ['name' => $o->name]);

        return response()->json(['id' => $o->id], 201);
    }

    public function show(string $id): JsonResponse
    {
        $o = self::org($id);
        $locations = $o->locations()->withCount('jobs')->orderBy('name')->get();
        $members = CustomerUser::where('organization_id', $o->id)->with(['user', 'location'])->get()->sortBy(fn ($m) => mb_strtolower($m->user?->name ?? ''));
        $jobs = $o->jobs()->with(['location', 'items'])->orderByDesc('pickup_date')->orderByDesc('created_at')->get();

        return response()->json([
            'organization' => CustomerPortal::organization($o, self::FILES) + ['notes' => $o->notes ?? ''],
            'locations' => $locations->map(fn ($l) => CustomerPortal::location($l) + ['jobs' => $l->jobs_count])->values()->all(),
            'users' => $members->filter(fn ($m) => $m->user)->map(fn ($m) => [
                'id' => $m->user->id, 'name' => $m->user->name, 'email' => $m->user->email, 'locale' => $m->user->locale, 'canSignIn' => $m->user->is_active,
                'location' => $m->location ? ['id' => $m->location->id, 'name' => $m->location->name] : null, 'lastLoginAt' => Model::iso($m->user->last_login_at),
            ])->values()->all(),
            'jobs' => $jobs->map(fn ($j) => CustomerPortal::jobSummary($j))->values()->all(),
        ]);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $o = self::org($id);
        $data = self::orgInput($request, $o);
        DB::transaction(function () use ($o, $data) {
            $o->forceFill($data)->save();
            if (! $data['is_active']) { // a blocked customer is signed out everywhere
                Session::whereIn('user_id', CustomerUser::where('organization_id', $o->id)->select('user_id'))->delete();
            }
        });
        Audit::log($request, 'customer.update', 'customer_organization', $o->id, ['name' => $o->name, 'isActive' => $o->is_active]);

        return response()->json(['ok' => true]);
    }

    /** Removes the customer with its branches, accounts, jobs and files. */
    public function destroy(Request $request, string $id): JsonResponse
    {
        $o = self::org($id);
        $keys = CustomerFile::where('organization_id', $o->id)->pluck('storage_key');
        DB::transaction(function () use ($o) {
            User::whereIn('id', CustomerUser::where('organization_id', $o->id)->select('user_id'))->where('type', 'CUSTOMER')->delete();
            CustomerRepairJob::where('organization_id', $o->id)->delete();
            $o->delete();
        });
        foreach ($keys as $k) {
            Storage::delete('PRIVATE', $k);
        }
        Audit::log($request, 'customer.delete', 'customer_organization', $o->id, ['name' => $o->name]);

        return response()->json(['ok' => true]);
    }

    /* ───── files ───── */

    public function upload(Request $request, string $id): JsonResponse
    {
        $o = self::org($id);
        $file = $request->file('file') ?? throw ApiError::badRequest('Choose a file to upload');
        $f = CustomerPortal::storeFile($file, $o->id, Actor::id($request));
        Audit::log($request, 'customer.file_upload', 'customer_organization', $o->id, ['name' => $f->original_name]);

        return response()->json(CustomerPortal::fileRef($f->id, collect([$f->id => $f]), self::FILES), 201);
    }

    public function file(Request $request, string $fileId): Response
    {
        Http::uuid($fileId);

        return CustomerPortal::send(CustomerFile::find($fileId) ?? throw ApiError::notFound('File'), $request->boolean('download'));
    }

    /* ───── branches ───── */

    private static function locationInput(Request $request): array
    {
        $b = $request->validate([
            'name' => ['required', 'string', 'min:1', 'max:200'],
            'address' => ['sometimes', 'nullable', 'string', 'max:200'], 'postcode' => ['sometimes', 'nullable', 'string', 'max:20'], 'city' => ['sometimes', 'nullable', 'string', 'max:120'],
            'contactName' => ['sometimes', 'nullable', 'string', 'max:200'], 'phone' => ['sometimes', 'nullable', 'string', 'max:60'], 'email' => ['sometimes', 'nullable', 'email', 'max:200'],
            'facilityManager' => ['sometimes', 'nullable', 'string', 'max:200'], 'isActive' => ['sometimes', 'boolean'],
        ]);

        return [
            'name' => trim($b['name']), 'address' => self::nullable($b['address'] ?? null), 'postcode' => self::nullable($b['postcode'] ?? null), 'city' => self::nullable($b['city'] ?? null),
            'contact_name' => self::nullable($b['contactName'] ?? null), 'phone' => self::nullable($b['phone'] ?? null), 'email' => self::nullable($b['email'] ?? null),
            'facility_manager' => self::nullable($b['facilityManager'] ?? null), 'is_active' => (bool) ($b['isActive'] ?? true),
        ];
    }

    public function storeLocation(Request $request, string $id): JsonResponse
    {
        $o = self::org($id);
        $l = CustomerLocation::create(self::locationInput($request) + ['organization_id' => $o->id]);
        Audit::log($request, 'customer.location_create', 'customer_location', $l->id, ['name' => $l->name]);

        return response()->json(['id' => $l->id], 201);
    }

    public function updateLocation(Request $request, string $locationId): JsonResponse
    {
        Http::uuid($locationId);
        $l = CustomerLocation::find($locationId) ?? throw ApiError::notFound('Branch');
        $l->forceFill(self::locationInput($request))->save();
        Audit::log($request, 'customer.location_update', 'customer_location', $l->id, ['name' => $l->name]);

        return response()->json(['ok' => true]);
    }

    public function destroyLocation(Request $request, string $locationId): JsonResponse
    {
        Http::uuid($locationId);
        $l = CustomerLocation::withCount('jobs')->find($locationId) ?? throw ApiError::notFound('Branch');
        if ($l->jobs_count) {
            throw ApiError::conflict('This branch has repair jobs. Remove them first, or mark the branch as inactive.');
        }
        $l->delete();
        Audit::log($request, 'customer.location_delete', 'customer_location', $l->id, ['name' => $l->name]);

        return response()->json(['ok' => true]);
    }

    /* ───── sign-in accounts ───── */

    private static function userInput(Request $request, string $orgId, ?User $current): array
    {
        $b = $request->validate([
            'name' => ['required', 'string', 'min:1', 'max:200'],
            'email' => ['required', 'email', 'max:200'],
            'password' => ['sometimes', 'nullable', 'string', 'max:200', function ($a, $v, $fail) {
                if ($v !== null && $v !== '' && ($p = Password::problem($v))) {
                    $fail($p);
                }
            }],
            'locationId' => ['sometimes', 'nullable', 'uuid'],
            'canSignIn' => ['sometimes', 'boolean'],
            'sendInvite' => ['sometimes', 'boolean'],
        ]);
        $email = mb_strtolower(trim($b['email']));
        $taken = User::where('email', $email)->first(['id']);
        if ($taken && $taken->id !== $current?->id) {
            throw self::field('email', 'This e-mail address is already in use', 409, 'EMAIL_IN_USE');
        }
        $locationId = $b['locationId'] ?? null;
        if ($locationId && ! CustomerLocation::whereKey($locationId)->where('organization_id', $orgId)->exists()) {
            throw self::field('locationId', 'Choose a branch of this customer');
        }

        return ['name' => trim($b['name']), 'email' => $email, 'password' => (string) ($b['password'] ?? ''), 'locationId' => $locationId,
            'locale' => 'en', 'canSignIn' => (bool) ($b['canSignIn'] ?? true), 'sendInvite' => (bool) ($b['sendInvite'] ?? false)];
    }

    /** E-mail with the sign-in address; the customer sets a password with "forgot password" unless one was given to them. */
    private static function invite(User $u, string $orgName): void
    {
        $lang = 'en'; // all customer-portal e-mails are in English
        $origin = config('fermeditech.web_origin');
        Mail::queue($u->email, 'customer.invite', $lang, ['name' => $u->name, 'organization' => $orgName, 'email' => $u->email,
            'loginUrl' => $origin.CustomerAuthController::path($lang, 'login'), 'actionUrl' => $origin.CustomerAuthController::path($lang, 'forgot')], 'user', $u->id, immediate: true);
    }

    /** After an approved access request: the request was approved, and the button opens the set-password page for this address. */
    private static function inviteApproved(User $u, string $orgName): void
    {
        $origin = config('fermeditech.web_origin');
        Mail::queue($u->email, 'customer.access_approved', 'en', ['name' => $u->name, 'organization' => $orgName, 'email' => $u->email,
            'loginUrl' => $origin.CustomerAuthController::path('en', 'login'),
            'actionUrl' => $origin.CustomerAuthController::path('en', 'forgot').'?email='.rawurlencode($u->email)], 'user', $u->id, immediate: true);
    }

    public function storeUser(Request $request, string $id): JsonResponse
    {
        $o = self::org($id);
        $i = self::userInput($request, $o->id, null);
        $u = DB::transaction(function () use ($i, $o) {
            $u = User::create([
                'email' => $i['email'], 'name' => $i['name'], 'type' => 'CUSTOMER', 'locale' => $i['locale'], 'is_active' => $i['canSignIn'],
                // Without a password the account gets an unusable random one: the customer sets theirs with the e-mailed code.
                'password_hash' => Password::hash($i['password'] !== '' ? $i['password'] : Crypto::randomToken(32)),
            ]);
            CustomerUser::create(['user_id' => $u->id, 'organization_id' => $o->id, 'location_id' => $i['locationId']]);

            return $u;
        });
        if ($i['sendInvite']) {
            self::invite($u, $o->name);
        }
        Audit::log($request, 'customer.user_create', 'user', $u->id, ['email' => $u->email, 'organization' => $o->name, 'invited' => $i['sendInvite']]);

        return response()->json(['id' => $u->id], 201);
    }

    private static function member(string $userId): CustomerUser
    {
        Http::uuid($userId);
        $m = CustomerUser::with(['user', 'organization'])->find($userId);

        return $m && $m->user ? $m : throw ApiError::notFound('Account');
    }

    public function updateUser(Request $request, string $userId): JsonResponse
    {
        $m = self::member($userId);
        $u = $m->user;
        $i = self::userInput($request, $m->organization_id, $u);
        DB::transaction(function () use ($m, $u, $i) {
            $data = ['email' => $i['email'], 'name' => $i['name'], 'locale' => $i['locale'], 'is_active' => $i['canSignIn']];
            if ($i['password'] !== '') {
                $data += ['password_hash' => Password::hash($i['password']), 'failed_login_count' => 0, 'locked_until' => null];
            }
            $signOut = $i['password'] !== '' || $i['email'] !== $u->email || ! $i['canSignIn'] || $i['locationId'] !== $m->location_id;
            $u->forceFill($data)->save();
            $m->forceFill(['location_id' => $i['locationId']])->save();
            if ($signOut) {
                Session::where('user_id', $u->id)->delete();
            }
        });
        if ($i['sendInvite']) {
            self::invite($u->refresh(), $m->organization->name);
        }
        Audit::log($request, 'customer.user_update', 'user', $u->id, ['email' => $i['email'], 'passwordChanged' => $i['password'] !== '', 'canSignIn' => $i['canSignIn']]);

        return response()->json(['ok' => true]);
    }

    public function destroyUser(Request $request, string $userId): JsonResponse
    {
        $m = self::member($userId);
        $email = $m->user->email;
        DB::transaction(fn () => $m->user->delete()); // sessions and the link go with it
        Audit::log($request, 'customer.user_delete', 'user', $userId, ['email' => $email]);

        return response()->json(['ok' => true]);
    }

    /* ───── access requests from the website ───── */

    /** Requests for portal access, newest first: ?status=PENDING|APPROVED|REJECTED, ?q (name, e-mail, phone, organisation), ?page. */
    public function accessRequests(Request $request): JsonResponse
    {
        $p = Http::pagination($request);
        $status = $request->validate(['status' => ['sometimes', 'nullable', Rule::in(['PENDING', 'APPROVED', 'REJECTED'])]])['status'] ?? null;
        $query = CustomerAccessRequest::query()
            ->when($status, fn ($q) => $q->where('status', $status))
            ->when($p['q'], fn ($q) => $q->where(function ($w) use ($p) {
                $s = "%{$p['q']}%";
                $w->where('organization_name', 'like', $s)->orWhere('branch', 'like', $s)->orWhere('name', 'like', $s)->orWhere('email', 'like', $s)->orWhere('phone', 'like', $s);
            }));
        $total = (clone $query)->count();
        $rows = $query->orderByRaw("status = 'PENDING' DESC")->orderByDesc('created_at')->forPage($p['page'], $p['pageSize'])->get();
        $orgs = CustomerOrganization::whereIn('id', $rows->pluck('organization_id')->filter())->pluck('name', 'id');
        $names = Actor::names($rows->pluck('handled_by')->filter());
        $items = $rows->map(fn (CustomerAccessRequest $r) => [
            'id' => $r->id, 'organization' => $r->organization_name ?? '', 'branch' => $r->branch ?? '', 'name' => $r->name, 'email' => $r->email, 'phone' => $r->phone ?? '',
            'message' => $r->message ?? '', 'locale' => $r->locale, 'status' => $r->status, 'createdAt' => Model::iso($r->created_at), 'handledAt' => Model::iso($r->handled_at),
            'handledBy' => $r->handled_by ? ($names[$r->handled_by] ?? null) : null, 'customer' => $r->organization_id ? ['id' => $r->organization_id, 'name' => $orgs[$r->organization_id] ?? ''] : null,
            'emailInUse' => $r->status === 'PENDING' && User::where('email', $r->email)->exists(),
            'rejectionReason' => $r->rejection_reason ?? '',
        ])->values()->all();
        $counts = CustomerAccessRequest::query()->selectRaw('status, COUNT(*) AS n')->groupBy('status')->pluck('n', 'status')->map(fn ($n) => (int) $n);

        return response()->json(array_merge(Http::paged($items, $total, $p['page'], $p['pageSize']), ['counts' => $counts]));
    }

    private static function accessRequest(string $id): CustomerAccessRequest
    {
        Http::uuid($id);

        return CustomerAccessRequest::find($id) ?? throw ApiError::notFound('Request');
    }

    /**
     * Approves a request: the person gets an account at the customer the admin chose (organizationId), sees all its
     * branches, and is e-mailed the invitation to set a password.
     */
    public function approveAccess(Request $request, string $requestId): JsonResponse
    {
        $r = self::accessRequest($requestId);
        if ($r->status !== 'PENDING') {
            throw ApiError::conflict('This request has already been handled');
        }
        $orgId = $request->validate(['organizationId' => ['required', 'uuid']], ['organizationId.*' => 'Choose the customer this person belongs to'])['organizationId'];
        $org = CustomerOrganization::find($orgId) ?? throw self::field('organizationId', 'Choose the customer this person belongs to');
        if (User::where('email', $r->email)->exists()) {
            throw ApiError::conflict('This e-mail address already has an account');
        }
        $user = DB::transaction(function () use ($r, $org, $request) {
            $user = User::create(['email' => $r->email, 'name' => $r->name, 'phone' => $r->phone, 'type' => 'CUSTOMER', 'locale' => 'en',
                'is_active' => true, 'password_hash' => Password::hash(Crypto::randomToken(32))]);
            CustomerUser::create(['user_id' => $user->id, 'organization_id' => $org->id, 'location_id' => null]);
            $r->forceFill(['status' => 'APPROVED', 'organization_id' => $org->id, 'user_id' => $user->id, 'handled_by' => Actor::id($request), 'handled_at' => now()])->save();

            return $user;
        });
        self::inviteApproved($user, $org->name);
        Audit::log($request, 'customer.access_approve', 'customer_access_request', $r->id, ['email' => $r->email, 'organization' => $org->name]);

        return response()->json(['ok' => true, 'organizationId' => $org->id, 'userId' => $user->id]);
    }

    /** Rejects a request with the admin's reason; the person is e-mailed that it was rejected, with that reason. */
    public function rejectAccess(Request $request, string $requestId): JsonResponse
    {
        $r = self::accessRequest($requestId);
        if ($r->status !== 'PENDING') {
            throw ApiError::conflict('This request has already been handled');
        }
        $reason = trim((string) $request->validate(['reason' => ['required', 'string', 'min:3', 'max:2000']], ['reason.*' => 'Write why the request is rejected (3 to 2000 characters)'])['reason']);
        if (mb_strlen($reason) < 3) {
            throw self::field('reason', 'Write why the request is rejected (3 to 2000 characters)');
        }
        $r->forceFill(['status' => 'REJECTED', 'rejection_reason' => $reason, 'handled_by' => Actor::id($request), 'handled_at' => now()])->save();
        $contact = (array) (Settings::get('business.contact') ?? []);
        Mail::queue($r->email, 'customer.access_rejected', 'en', ['name' => $r->name, 'reason' => $reason, 'supportPhone' => (string) ($contact['customerServicePhone'] ?? '')], 'customer_access_request', $r->id, "customer.access_rejected:{$r->id}", immediate: true);
        Audit::log($request, 'customer.access_reject', 'customer_access_request', $r->id, ['email' => $r->email, 'organization' => $r->organization_name]);

        return response()->json(['ok' => true]);
    }

    /* ───── repair jobs ───── */

    private static function jobInput(Request $request, string $orgId): array
    {
        $date = ['sometimes', 'nullable', 'date_format:Y-m-d'];
        $b = $request->validate([
            'locationId' => ['required', 'uuid'],
            'orderNumber' => ['sometimes', 'nullable', 'string', 'max:60'],
            'status' => ['sometimes', Rule::in(self::STATUSES)],
            'pickupDate' => $date, 'deliveryDate' => $date,
            'contactName' => ['sometimes', 'nullable', 'string', 'max:200'], 'contactPhone' => ['sometimes', 'nullable', 'string', 'max:60'],
            'invoiceStatus' => ['sometimes', Rule::in(['NONE', 'OPEN', 'PAID'])],
            'workOrderFileId' => ['sometimes', 'nullable', 'uuid'], 'invoiceFileId' => ['sometimes', 'nullable', 'uuid'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'items' => ['sometimes', 'array', 'max:300'],
            'items.*.brand' => ['required', 'string', 'min:1', 'max:120'], 'items.*.model' => ['sometimes', 'nullable', 'string', 'max:200'],
            'items.*.serialNumber' => ['sometimes', 'nullable', 'string', 'max:120'], 'items.*.runningHours' => ['sometimes', 'nullable', 'string', 'max:40'],
            'items.*.workPerformed' => ['sometimes', 'nullable', 'string', 'max:5000'], 'items.*.photoFileId' => ['sometimes', 'nullable', 'uuid'],
            'loans' => ['sometimes', 'array', 'max:100'],
            'loans.*.brand' => ['required', 'string', 'min:1', 'max:120'], 'loans.*.model' => ['sometimes', 'nullable', 'string', 'max:200'],
            'loans.*.serialNumber' => ['sometimes', 'nullable', 'string', 'max:120'], 'loans.*.deliveredOn' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'loans.*.returnedOn' => ['sometimes', 'nullable', 'date_format:Y-m-d'], 'loans.*.notes' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'notify' => ['sometimes', 'boolean'],
        ], ['items.*.brand.required' => 'Enter the brand of every device', 'loans.*.brand.required' => 'Enter the brand of every loan device']);
        if (! CustomerLocation::whereKey($b['locationId'])->where('organization_id', $orgId)->exists()) {
            throw self::field('locationId', 'Choose a branch of this customer');
        }
        if (! empty($b['pickupDate']) && ! empty($b['deliveryDate']) && $b['deliveryDate'] < $b['pickupDate']) {
            throw self::field('deliveryDate', 'The delivery date cannot be before the pickup date');
        }
        $items = array_values(array_map(fn ($it, $n) => [
            'brand' => trim($it['brand']), 'model' => self::nullable($it['model'] ?? null), 'serial_number' => self::nullable($it['serialNumber'] ?? null),
            'running_hours' => self::nullable($it['runningHours'] ?? null), 'work_performed' => self::nullable($it['workPerformed'] ?? null),
            'photo_file_id' => CustomerPortal::assertFile($it['photoFileId'] ?? null, $orgId, "items.{$n}.photoFileId"), 'position' => $n,
        ], $b['items'] ?? [], array_keys($b['items'] ?? [])));
        $loans = array_values(array_map(fn ($l, $n) => [
            'brand' => trim($l['brand']), 'model' => self::nullable($l['model'] ?? null), 'serial_number' => self::nullable($l['serialNumber'] ?? null),
            'delivered_on' => $l['deliveredOn'] ?? null, 'returned_on' => $l['returnedOn'] ?? null, 'notes' => self::nullable($l['notes'] ?? null), 'position' => $n,
        ], $b['loans'] ?? [], array_keys($b['loans'] ?? [])));

        return [
            'job' => [
                'location_id' => $b['locationId'], 'order_number' => self::nullable($b['orderNumber'] ?? null), 'status' => $b['status'] ?? 'PLANNED',
                'pickup_date' => $b['pickupDate'] ?? null, 'delivery_date' => $b['deliveryDate'] ?? null,
                'contact_name' => self::nullable($b['contactName'] ?? null), 'contact_phone' => self::nullable($b['contactPhone'] ?? null),
                'invoice_status' => $b['invoiceStatus'] ?? 'NONE',
                'work_order_file_id' => CustomerPortal::assertFile($b['workOrderFileId'] ?? null, $orgId, 'workOrderFileId'),
                'invoice_file_id' => CustomerPortal::assertFile($b['invoiceFileId'] ?? null, $orgId, 'invoiceFileId'),
                'notes' => self::nullable($b['notes'] ?? null),
            ],
            'items' => $items, 'loans' => $loans, 'notify' => (bool) ($b['notify'] ?? false),
        ];
    }

    private static function saveChildren(CustomerRepairJob $j, array $i): void
    {
        $j->items()->delete();
        $j->loans()->delete();
        foreach ($i['items'] as $it) {
            $j->items()->create($it);
        }
        foreach ($i['loans'] as $l) {
            $j->loans()->create($l);
        }
    }

    /** E-mails the job's status to the customer's accounts that see this branch. */
    private static function notify(CustomerRepairJob $j): int
    {
        $j->load(['location', 'organization']);
        $members = CustomerUser::where('organization_id', $j->organization_id)->where(fn ($q) => $q->whereNull('location_id')->orWhere('location_id', $j->location_id))
            ->with('user')->get()->filter(fn ($m) => $m->user && $m->user->is_active);
        $labels = ['PLANNED' => ['Gepland', 'Planned'], 'PICKED_UP' => ['Opgehaald', 'Picked up'], 'IN_REPAIR' => ['In reparatie', 'In repair'], 'DELIVERED' => ['Geleverd', 'Delivered']];
        foreach ($members as $m) {
            Mail::queue($m->user->email, 'customer.job_update', 'en', [
                'name' => $m->user->name, 'location' => $j->location->name, 'orderNumber' => $j->order_number ?? '-', 'status' => $labels[$j->status][1],
                'actionUrl' => config('fermeditech.web_origin')."/customer/jobs/{$j->id}",
            ], 'customer_repair_job', $j->id);
        }

        return $members->count();
    }

    public function storeJob(Request $request, string $id): JsonResponse
    {
        $o = self::org($id);
        $i = self::jobInput($request, $o->id);
        $j = DB::transaction(function () use ($o, $i) {
            $j = CustomerRepairJob::create($i['job'] + ['organization_id' => $o->id]);
            self::saveChildren($j, $i);

            return $j;
        });
        $notified = $i['notify'] ? self::notify($j) : 0;
        Audit::log($request, 'customer.job_create', 'customer_repair_job', $j->id, ['orderNumber' => $j->order_number, 'devices' => count($i['items']), 'notified' => $notified]);

        return response()->json(['id' => $j->id, 'notified' => $notified], 201);
    }

    private static function job(string $jobId): CustomerRepairJob
    {
        Http::uuid($jobId);

        return CustomerRepairJob::with(['location', 'items', 'loans', 'organization'])->find($jobId) ?? throw ApiError::notFound('Repair job');
    }

    public function showJob(string $jobId): JsonResponse
    {
        $j = self::job($jobId);

        return response()->json(CustomerPortal::jobDetail($j, self::FILES) + ['organization' => ['id' => $j->organization->id, 'name' => $j->organization->name]]);
    }

    public function updateJob(Request $request, string $jobId): JsonResponse
    {
        $j = self::job($jobId);
        $i = self::jobInput($request, $j->organization_id);
        DB::transaction(function () use ($j, $i) {
            $j->forceFill($i['job'])->save();
            self::saveChildren($j, $i);
        });
        $notified = $i['notify'] ? self::notify($j) : 0;
        Audit::log($request, 'customer.job_update', 'customer_repair_job', $j->id, ['orderNumber' => $j->order_number, 'status' => $j->status, 'devices' => count($i['items']), 'notified' => $notified]);

        return response()->json(['ok' => true, 'notified' => $notified]);
    }
}

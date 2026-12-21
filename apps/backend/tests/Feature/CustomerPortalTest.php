<?php

namespace Tests\Feature;

use App\Models\AuthToken;
use App\Models\CustomerAccessRequest;
use App\Models\CustomerLocation;
use App\Models\CustomerOrganization;
use App\Models\CustomerRepairJob;
use App\Models\CustomerProfile;
use App\Models\CustomerUser;
use App\Models\EmailLog;
use App\Models\Manufacturer;
use App\Models\Setting;
use App\Models\User;
use App\Support\Password;
use Illuminate\Http\UploadedFile;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class CustomerPortalTest extends TestCase
{
    /** An organisation with two branches and one job per branch. */
    private function customer(string $name = 'Axion Continu'): array
    {
        $o = CustomerOrganization::create(['name' => $name, 'is_active' => true]);
        $a = CustomerLocation::create(['organization_id' => $o->id, 'name' => "{$name} A", 'city' => 'Utrecht']);
        $b = CustomerLocation::create(['organization_id' => $o->id, 'name' => "{$name} B", 'city' => 'Lopik']);
        $ja = CustomerRepairJob::create(['organization_id' => $o->id, 'location_id' => $a->id, 'order_number' => 'A-1', 'pickup_date' => '2026-05-20', 'invoice_status' => 'OPEN']);
        $ja->items()->create(['brand' => 'Inogen', 'model' => 'G3', 'serial_number' => 'IN1', 'position' => 0]);
        $ja->items()->create(['brand' => 'Kröber', 'model' => '4.0', 'serial_number' => 'K1', 'position' => 1]);
        $jb = CustomerRepairJob::create(['organization_id' => $o->id, 'location_id' => $b->id, 'order_number' => 'B-1', 'pickup_date' => '2026-05-21']);
        $jb->items()->create(['brand' => 'Inogen', 'serial_number' => 'IN2', 'position' => 0]);

        return compact('o', 'a', 'b', 'ja', 'jb');
    }

    private function customerUser(CustomerOrganization $o, ?CustomerLocation $only = null): User
    {
        $u = $this->makeUser(['email' => 'klant-'.Str::random(6).'@test.local', 'type' => 'CUSTOMER', 'name' => 'Klant']);
        CustomerUser::create(['user_id' => $u->id, 'organization_id' => $o->id, 'location_id' => $only?->id]);

        return $u;
    }

    private function signOut(): void
    {
        $this->sessionCookies = [];
        $this->unencryptedCookies = [];
        $this->csrf = '';
    }

    public function test_each_account_type_signs_in_only_on_its_own_page(): void
    {
        $c = $this->customer();
        $customer = $this->customerUser($c['o']);
        $admin = $this->makeUser();
        $m = Manufacturer::create(['name' => 'Inogen', 'slug' => 'inogen', 'is_active' => true]);
        $mfr = $this->makeUser(['email' => 'mfr@test.local', 'type' => 'MANUFACTURER', 'manufacturer_id' => $m->id]);

        $this->signIn($customer, area: 'admin')->assertStatus(401);
        $this->signIn($customer, area: 'manufacturer')->assertStatus(401);
        $this->signIn($admin, area: 'customer')->assertStatus(401);
        $this->signIn($mfr, area: 'customer')->assertStatus(401);
        // The existing areas still work as before.
        $this->signIn($mfr, area: 'manufacturer')->assertOk();
        $this->api('GET', '/api/manufacturer/me')->assertOk();
        $this->api('GET', '/api/customer/me')->assertStatus(403);
        $this->signOut();
        $this->signIn($admin)->assertOk();
        $this->api('GET', '/api/customer/dashboard')->assertStatus(403);
        $this->signOut();

        $this->signIn($customer, area: 'customer')->assertOk()->assertJson(['mfa' => 'NOT_REQUIRED']);
        $this->api('GET', '/api/auth/me')->assertJsonPath('user.type', 'CUSTOMER')->assertJsonPath('permissions', []);
        $this->api('GET', '/api/admin/customers')->assertStatus(403);
        $this->api('GET', '/api/manufacturer/me')->assertStatus(403);
    }

    public function test_customer_sees_its_own_repairs_only(): void
    {
        $c = $this->customer();
        $other = $this->customer('Andere Zorg');
        $this->signIn($this->customerUser($c['o']), area: 'customer')->assertOk();

        $d = $this->api('GET', '/api/customer/dashboard')->assertOk();
        $this->assertSame(['A-1', 'B-1'], collect($d->json('jobs'))->pluck('orderNumber')->sort()->values()->all());
        $this->assertSame(['brand' => 'Inogen', 'count' => 2], $d->json('brands.0'));
        $d->assertJsonPath('totals.devices', 3)->assertJsonPath('totals.openInvoices', 1);

        $this->api('GET', "/api/customer/jobs/{$c['ja']->id}")->assertOk()->assertJsonPath('items.1.brand', 'Kröber')->assertJsonPath('location.city', 'Utrecht')->assertJsonPath('loans', []);
        $this->api('GET', "/api/customer/jobs/{$other['ja']->id}")->assertStatus(404);
        $this->api('GET', "/api/customer/locations/{$other['a']->id}")->assertStatus(404);
        $this->assertCount(2, $this->api('GET', '/api/customer/locations')->assertOk()->json('items'));
        $this->assertCount(2, $this->api('GET', "/api/customer/locations/{$c['a']->id}")->assertOk()->json('repairs'));
    }

    public function test_customer_changes_the_status_of_its_own_repair_and_staff_is_emailed(): void
    {
        Setting::updateOrCreate(['key' => 'business.contact'], ['group' => 'business', 'value' => ['customerServiceEmail' => 'service@fermeditech.test']]);
        $c = $this->customer();
        $other = $this->customer('Andere Zorg');
        $this->signIn($this->customerUser($c['o']), area: 'customer')->assertOk();

        $this->api('PUT', "/api/customer/jobs/{$c['ja']->id}/status", ['status' => 'DELIVERED'])->assertOk()->assertJsonPath('status', 'DELIVERED');
        $this->assertSame('DELIVERED', $c['ja']->fresh()->status);
        $this->api('GET', "/api/customer/jobs/{$c['ja']->id}")->assertJsonPath('status', 'DELIVERED');
        $this->assertSame(1, EmailLog::where('recipient', 'service@fermeditech.test')->where('template_key', 'customer.job_status_by_customer')->count());
        // The same status again changes nothing and sends nothing.
        $this->api('PUT', "/api/customer/jobs/{$c['ja']->id}/status", ['status' => 'DELIVERED'])->assertOk();
        $this->assertSame(1, EmailLog::where('template_key', 'customer.job_status_by_customer')->count());
        $this->api('PUT', "/api/customer/jobs/{$c['ja']->id}/status", ['status' => 'LOST'])->assertStatus(400);
        $this->api('PUT', "/api/customer/jobs/{$other['ja']->id}/status", ['status' => 'DELIVERED'])->assertNotFound();
        $this->assertNotSame('DELIVERED', $other['ja']->fresh()->status);
    }

    public function test_an_account_limited_to_one_branch_sees_only_that_branch(): void
    {
        $c = $this->customer();
        $this->signIn($this->customerUser($c['o'], $c['b']), area: 'customer')->assertOk();
        $this->assertSame(['B-1'], collect($this->api('GET', '/api/customer/dashboard')->json('jobs'))->pluck('orderNumber')->all());
        $this->api('GET', "/api/customer/jobs/{$c['ja']->id}")->assertStatus(404);
        $this->assertCount(1, $this->api('GET', '/api/customer/locations')->json('items'));
        $this->api('GET', '/api/customer/me')->assertJsonPath('location.name', 'Axion Continu B');
    }

    public function test_a_blocked_customer_cannot_sign_in_and_is_signed_out(): void
    {
        $c = $this->customer();
        $u = $this->customerUser($c['o']);
        $this->signIn($u, area: 'customer')->assertOk();
        $c['o']->forceFill(['is_active' => false])->save();
        $this->api('GET', '/api/customer/me')->assertStatus(403);
        $this->signOut();
        $this->signIn($u, area: 'customer')->assertStatus(401);
    }

    public function test_admin_manages_customers_branches_accounts_and_jobs(): void
    {
        $this->signIn($this->makeUser())->assertOk();
        $id = $this->api('POST', '/api/admin/customers', ['name' => 'Axion Continu', 'email' => 'info@axion.test'])->assertCreated()->json('id');
        $this->api('POST', '/api/admin/customers', ['name' => 'Axion Continu'])->assertStatus(409);
        $loc = $this->api('POST', "/api/admin/customers/{$id}/locations", ['name' => 'Huis aan de Vecht', 'city' => 'Utrecht', 'contactName' => 'Martijn'])->assertCreated()->json('id');

        $pdf = UploadedFile::fake()->createWithContent('werkbon.pdf', "%PDF-1.4\n%test\n");
        $file = $this->api('POST', "/api/admin/customers/{$id}/files", ['file' => $pdf])->assertCreated()->json();
        $this->api('POST', "/api/admin/customers/{$id}/files", ['file' => UploadedFile::fake()->createWithContent('x.html', '<html>')])->assertStatus(400);

        $job = $this->api('POST', "/api/admin/customers/{$id}/jobs", [
            'locationId' => $loc, 'orderNumber' => '5487236', 'status' => 'DELIVERED', 'pickupDate' => '2026-05-20', 'deliveryDate' => '2026-06-20', 'invoiceStatus' => 'PAID',
            'workOrderFileId' => $file['id'],
            'items' => [['brand' => 'Visionaire', 'model' => '5', 'serialNumber' => '1226589', 'runningHours' => '30058', 'workPerformed' => 'Sieve beds vervangen']],
            'loans' => [['brand' => 'Inogen', 'model' => 'G5', 'deliveredOn' => '2026-05-20']],
        ])->assertCreated()->assertJsonPath('orderNumber', '1001')->json('id'); // numbered automatically; a sent number is ignored
        $this->api('POST', "/api/admin/customers/{$id}/jobs", ['locationId' => $loc, 'pickupDate' => '2026-06-20', 'deliveryDate' => '2026-05-20'])
            ->assertStatus(400)->assertJsonPath('error.details.0.path', 'deliveryDate');
        $this->api('GET', "/api/admin/customer-jobs/{$job}")->assertOk()->assertJsonPath('items.0.serialNumber', '1226589')->assertJsonPath('loans.0.brand', 'Inogen')
            ->assertJsonPath('workOrder.name', 'werkbon.pdf')->assertJsonPath('orderNumber', '1001');

        $userId = $this->api('POST', "/api/admin/customers/{$id}/users", ['name' => 'Anne', 'email' => 'Anne@Axion.test', 'sendInvite' => true])->assertCreated()->json('id');
        $this->assertSame('customer.invite', EmailLog::where('recipient', 'anne@axion.test')->value('template_key'));
        $this->api('POST', "/api/admin/customers/{$id}/users", ['name' => 'Dup', 'email' => 'anne@axion.test'])->assertStatus(409);
        $this->api('PUT', "/api/admin/customer-users/{$userId}", ['name' => 'Anne', 'email' => 'anne@axion.test', 'password' => 'Correct-Horse-9!'])->assertOk();
        $this->api('PUT', "/api/admin/customer-jobs/{$job}", ['locationId' => $loc, 'orderNumber' => '5487236', 'status' => 'DELIVERED', 'invoiceStatus' => 'PAID', 'workOrderFileId' => $file['id'],
            'items' => [['brand' => 'Visionaire', 'model' => '5']], 'notify' => true])->assertOk()->assertJsonPath('notified', 1);
        $this->api('DELETE', "/api/admin/customer-locations/{$loc}")->assertStatus(409);
        $this->api('DELETE', "/api/admin/customer-jobs/{$job}")->assertNotFound(); // repair jobs cannot be deleted
        $this->api('GET', "/api/admin/customers/{$id}")->assertOk()->assertJsonPath('users.0.email', 'anne@axion.test')->assertJsonPath('jobs.0.itemCount', 1);

        // The customer sees the job and can download its work order; a file of another customer stays hidden.
        $this->signOut();
        $this->signIn(User::find($userId), area: 'customer')->assertOk();
        $this->api('GET', "/api/customer/jobs/{$job}")->assertOk()->assertJsonPath('workOrder.url', "/api/customer/files/{$file['id']}");
        $res = $this->withUnencryptedCookies($this->sessionCookies)->get("/api/customer/files/{$file['id']}?download=1");
        $res->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertStringContainsString('attachment', $res->headers->get('Content-Disposition'));
        $other = $this->customer('Andere Zorg');
        $this->api('GET', "/api/customer/jobs/{$other['ja']->id}")->assertStatus(404);

        // Deleting the customer removes its accounts too.
        $this->signOut();
        $this->signIn($this->makeUser())->assertOk();
        $this->api('DELETE', "/api/admin/customers/{$id}")->assertOk();
        $this->assertNull(User::find($userId));
    }

    public function test_customer_password_reset_with_an_emailed_code(): void
    {
        $c = $this->customer();
        $u = $this->customerUser($c['o']);
        // The manufacturer endpoint does nothing for a customer address.
        $this->api('POST', '/api/auth/manufacturer/password/forgot', ['email' => $u->email])->assertOk();
        $this->assertSame(0, AuthToken::where('user_id', $u->id)->count());

        $this->api('POST', '/api/auth/customer/password/forgot', ['email' => $u->email, 'locale' => 'nl'])->assertOk();
        $this->assertSame('en', EmailLog::where('template_key', 'customer.password_code')->latest('created_at')->value('locale'));
        $log = EmailLog::where('recipient', $u->email)->firstOrFail();
        $this->assertSame('customer.password_code', $log->template_key);
        $code = (string) ((array) $log->payload)['code'];
        $this->api('POST', '/api/auth/manufacturer/password/verify-code', ['email' => $u->email, 'code' => $code])->assertStatus(400);
        $token = $this->api('POST', '/api/auth/customer/password/verify-code', ['email' => $u->email, 'code' => $code])->assertOk()->json('token');
        $this->api('POST', '/api/auth/password/reset', ['token' => $token, 'password' => 'New-Strong-Pass-7!'])->assertOk();
        $this->assertTrue(Password::verify($u->fresh()->password_hash, 'New-Strong-Pass-7!'));
        $this->signIn($u, 'New-Strong-Pass-7!', 'customer')->assertOk();
    }

    public function test_admin_adds_a_customer_directly(): void
    {
        $this->signIn($this->makeUser())->assertOk();
        $this->api('POST', '/api/admin/customer-accounts', ['email' => 'x@y.test'])->assertStatus(400)->assertJsonPath('error.details.0.path', 'name');
        // The admin chooses the password (at least 8 characters, nothing else required).
        $this->api('POST', '/api/admin/customer-accounts', ['name' => 'Kees', 'email' => 'kees@example.test', 'password' => 'kort'])->assertStatus(400)->assertJsonPath('error.details.0.path', 'password');
        $id = $this->api('POST', '/api/admin/customer-accounts', ['name' => ' Kees Bakker ', 'email' => 'Kees@Example.test', 'phone' => '06 1234 5678', 'password' => 'kees2026'])
            ->assertCreated()->json('id');
        $u = User::findOrFail($id);
        $this->assertSame(['CUSTOMER', 'kees@example.test', 'Kees Bakker', '06 1234 5678', true], [$u->type, $u->email, $u->name, $u->phone, (bool) $u->is_active]);
        $this->assertNull(CustomerUser::find($id));
        // The password is shown to the admin (page and list), no e-mail goes out, and the customer signs in with it.
        $this->api('GET', "/api/admin/customer-accounts/{$id}")->assertOk()->assertJsonPath('email', 'kees@example.test')->assertJsonPath('password', 'kees2026');
        $this->api('GET', '/api/admin/customer-directory?q=kees')->assertJsonPath('items.0.password', 'kees2026');
        $this->assertSame(0, EmailLog::where('recipient', 'kees@example.test')->count());
        $this->assertNotSame('kees2026', CustomerProfile::find($id)->portal_password); // stored encrypted
        $this->signOut();
        $this->signIn($u, 'kees2026', 'customer')->assertOk();
        $this->signOut();
        // A new password from the admin replaces the old one.
        $this->signIn($this->makeUser())->assertOk();
        $this->api('PUT', "/api/admin/customer-accounts/{$id}", ['name' => 'Kees Bakker', 'password' => 'nieuw-2027'])->assertOk();
        $this->api('GET', "/api/admin/customer-accounts/{$id}")->assertJsonPath('password', 'nieuw-2027');
        $this->signOut();
        $this->signIn($u, 'kees2026', 'customer')->assertStatus(401);
        $this->signIn($u, 'nieuw-2027', 'customer')->assertOk();
        // The customer changes it themselves: the admin's copy no longer works, so it is cleared.
        $this->api('POST', '/api/auth/password', ['currentPassword' => 'nieuw-2027', 'newPassword' => 'Eigen-Wachtwoord-9!'])->assertOk();
        $this->assertSame('', CustomerProfile::passwordOf($id));
        $this->signOut();
        $this->signIn($this->makeUser())->assertOk();
        // The same address twice is refused.
        $this->api('POST', '/api/admin/customer-accounts', ['name' => 'Kees', 'email' => 'kees@example.test', 'password' => 'kees2026'])->assertStatus(409)->assertJsonPath('error.code', 'EMAIL_IN_USE');
        // Also with other capitals or spaces: the address is the customer's sign-in name, so it must be unique.
        $this->api('POST', '/api/admin/customer-accounts', ['name' => 'Kees', 'email' => ' KEES@Example.TEST ', 'password' => 'kees2026'])->assertStatus(409)
            ->assertJsonPath('error.details.0.path', 'email')->assertJsonPath('error.details.0.message', 'This e-mail address already has an account');
        // Not even when another type of account (an admin or a manufacturer) uses it.
        $this->api('POST', '/api/admin/customer-accounts', ['name' => 'Kees', 'email' => $this->makeUser(['email' => 'staff@example.test'])->email, 'password' => 'kees2026'])->assertStatus(409);
        // Address and contacts: saved on create and on update, shown in the list, searchable, and shown to the customer.
        $loc = $this->api('POST', '/api/admin/customer-accounts', ['name' => 'Bijnkershoek', 'email' => 'loc@example.test', 'password' => 'locatie-1',
            'address' => 'Van Bijnkershoeklaan 250', 'postalCode' => '3527 XL', 'city' => 'Utrecht', 'contactPerson' => '', 'facilityManager' => 'Anne Dirkse'])->assertCreated()->json('id');
        $this->api('GET', "/api/admin/customer-accounts/{$loc}")->assertJsonPath('address', 'Van Bijnkershoeklaan 250')->assertJsonPath('postalCode', '3527 XL')
            ->assertJsonPath('city', 'Utrecht')->assertJsonPath('contactPerson', '')->assertJsonPath('facilityManager', 'Anne Dirkse');
        $this->api('PUT', "/api/admin/customer-accounts/{$loc}", ['name' => 'Bijnkershoek', 'contactPerson' => 'Mervin TD', 'city' => 'IJsselstein'])->assertOk();
        $this->api('GET', "/api/admin/customer-accounts/{$loc}")->assertJsonPath('contactPerson', 'Mervin TD')->assertJsonPath('city', 'IJsselstein')->assertJsonPath('address', 'Van Bijnkershoeklaan 250');
        $this->api('GET', '/api/admin/customer-directory?q=ijsselstein')->assertJsonPath('total', 1)->assertJsonPath('items.0.city', 'IJsselstein');
        $this->assertSame('Bijnkershoek', $this->api('GET', '/api/admin/customer-accounts?q=Mervin')->json('items.0.name'));
        // An address with a request waiting for approval: approve that request instead.
        $this->signOut();
        $this->requestAccess(['email' => 'wacht@example.test'])->assertCreated();
        $this->signIn($this->makeUser())->assertOk();
        $this->api('POST', '/api/admin/customer-accounts', ['name' => 'Wacht', 'email' => 'wacht@example.test', 'password' => 'wacht-123'])->assertStatus(409)->assertJsonPath('error.code', 'REQUEST_PENDING');
    }

    public function test_companies_and_the_customers_linked_to_them(): void
    {
        $this->signIn($this->makeUser())->assertOk();
        $this->api('POST', '/api/admin/companies', ['name' => 'A'])->assertStatus(400)->assertJsonPath('error.details.0.path', 'name');
        // A logo must be an uploaded image.
        $this->api('POST', '/api/admin/companies', ['name' => 'Axion Continu', 'logoId' => '0192d4f0-0000-7000-8000-000000000000'])->assertStatus(400);
        $axion = $this->api('POST', '/api/admin/companies', ['name' => ' Axion Continu '])->assertCreated()->json('id');
        $this->api('POST', '/api/admin/companies', ['name' => 'Axion Continu'])->assertStatus(409)->assertJsonPath('error.details.0.path', 'name');
        $other = $this->api('POST', '/api/admin/companies', ['name' => 'Other Care'])->assertCreated()->json('id');
        $this->api('PUT', "/api/admin/companies/{$other}", ['name' => 'Axion Continu'])->assertStatus(409);
        $this->api('PUT', "/api/admin/companies/{$other}", ['name' => 'Zorggroep Zuid'])->assertOk();
        // A customer is linked to a company when created or edited; an unknown company is refused.
        $this->api('POST', '/api/admin/customer-accounts', ['name' => 'Domstate', 'email' => 'dom@example.test', 'password' => 'domstate-1', 'companyId' => '0192d4f0-0000-7000-8000-000000000000'])
            ->assertStatus(400)->assertJsonPath('error.details.0.path', 'companyId');
        $dom = $this->api('POST', '/api/admin/customer-accounts', ['name' => 'Domstate', 'email' => 'dom@example.test', 'password' => 'domstate-1', 'companyId' => $axion])->assertCreated()->json('id');
        $solo = $this->api('POST', '/api/admin/customer-accounts', ['name' => 'Jan Solo', 'email' => 'jan@example.test', 'password' => 'jansolo-1'])->assertCreated()->json('id');
        $this->api('GET', "/api/admin/customer-accounts/{$dom}")->assertJsonPath('companyId', $axion)->assertJsonPath('company', 'Axion Continu');
        $this->api('GET', "/api/admin/customer-accounts/{$solo}")->assertJsonPath('companyId', '')->assertJsonPath('company', '');
        $this->api('GET', '/api/admin/companies')->assertJsonPath('items.0.name', 'Axion Continu')->assertJsonPath('items.0.customers', 1)->assertJsonPath('items.1.customers', 0);
        // The Customers list shows the company, filters by it and finds customers by its name.
        $this->api('GET', "/api/admin/customer-directory?company={$axion}")->assertJsonPath('total', 1)->assertJsonPath('items.0.company', 'Axion Continu')->assertJsonPath('items.0.companyLogo', null);
        $this->api('GET', '/api/admin/customer-directory?q=axion')->assertJsonPath('total', 1)->assertJsonPath('items.0.name', 'Domstate');
        $this->api('GET', '/api/admin/customer-accounts?q=axion')->assertJsonCount(1, 'items');
        // New repair job: customers carry their company, so the admin picks the company first.
        $choices = collect($this->api('GET', '/api/admin/repair-job-customers')->assertOk()->json('items'))->keyBy('id');
        $this->assertSame([$axion, ''], [$choices[$dom]['companyId'], $choices[$solo]['companyId']]);
        // Moving to another company and back to none.
        $this->api('PUT', "/api/admin/customer-accounts/{$dom}", ['name' => 'Domstate', 'companyId' => $other])->assertOk();
        $this->api('GET', "/api/admin/customer-accounts/{$dom}")->assertJsonPath('company', 'Zorggroep Zuid');
        $this->api('PUT', "/api/admin/customer-accounts/{$dom}", ['name' => 'Domstate', 'companyId' => $axion])->assertOk();
        // The customer sees the company on the Account page.
        $this->signOut();
        $this->signIn(User::findOrFail($dom), 'domstate-1', 'customer')->assertOk();
        $this->api('GET', '/api/customer/me')->assertOk()->assertJsonPath('company.name', 'Axion Continu')->assertJsonPath('company.logo', null);
        $this->signOut();
        $this->signIn(User::findOrFail($solo), 'jansolo-1', 'customer')->assertOk();
        $this->api('GET', '/api/customer/me')->assertOk()->assertJsonPath('company', null);
        $this->signOut();
        $this->signIn($this->makeUser())->assertOk();
        $this->api('PUT', "/api/admin/customer-accounts/{$dom}", ['name' => 'Domstate', 'companyId' => ''])->assertOk();
        $this->api('GET', "/api/admin/customer-accounts/{$dom}")->assertJsonPath('companyId', '');
        // Companies cannot be deleted.
        $this->api('DELETE', "/api/admin/companies/{$axion}")->assertStatus(404);
    }

    /** The uncompressed text of a generated PDF (its content streams). */
    private function pdfText(string $pdf): string
    {
        preg_match_all('/stream\n(.*?)\nendstream/s', $pdf, $m);

        return iconv('Windows-1252', 'UTF-8', implode("\n", array_map(fn ($s) => @gzuncompress($s) ?: $s, $m[1])));
    }

    public function test_job_costs_and_the_repair_and_loan_invoices(): void
    {
        $anne = $this->makeUser(['email' => 'anne@personal.test', 'type' => 'CUSTOMER', 'name' => 'Anne de Vries']);
        $bob = $this->makeUser(['email' => 'bob@personal.test', 'type' => 'CUSTOMER', 'name' => 'Bob']);
        CustomerProfile::saveFor($anne->id, ['address' => 'Dorpsstraat 1', 'postalCode' => '1234 AB', 'city' => 'Utrecht']);
        $this->signIn($this->makeUser())->assertOk();
        $job = ['pickupDate' => '2026-12-01', 'items' => [['brand' => 'Inogen', 'model' => 'One G5', 'serialNumber' => 'S1', 'cost' => '1.234,50', 'workPerformed' => 'New sieve beds'],
            ['brand' => 'Philips', 'serialNumber' => 'S2', 'cost' => '100']]];
        // A cost must be an amount.
        $this->api('POST', "/api/admin/customer-accounts/{$anne->id}/jobs", ['items' => [['brand' => 'Inogen', 'cost' => 'abc']]])->assertStatus(400)->assertJsonPath('error.details.0.path', 'items.0.cost');
        $id = $this->api('POST', "/api/admin/customer-accounts/{$anne->id}/jobs", $job)->assertCreated()->json('id');
        $this->api('GET', "/api/admin/customer-jobs/{$id}")->assertJsonPath('items.0.cost', '1234.50')->assertJsonPath('items.1.cost', '100.00')
            ->assertJsonPath('repairInvoice', null)->assertJsonPath('loanInvoice', null);

        // Without loan devices only the repair invoice is made; the invoice status becomes Open.
        $r = $this->api('POST', "/api/admin/customer-jobs/{$id}/invoices")->assertOk()->assertJsonPath('loanInvoice', null)->assertJsonPath('invoiceStatus', 'OPEN');
        $repairId = $r->json('repairInvoice.id');
        $this->assertNotNull($repairId);
        $pdf = $this->get("/api/admin/customer-files/{$repairId}", ['Origin' => config('fermeditech.web_origin')])->assertOk()->assertHeader('Content-Type', 'application/pdf')->getContent();
        $this->assertStringStartsWith('%PDF-1.4', $pdf);
        $text = $this->pdfText($pdf);
        foreach (['INVOICE', 'Repair', 'Anne de Vries', 'Dorpsstraat 1', '1234 AB Utrecht', 'Inogen One G5', 'New sieve beds', '€ 1.234,50', '€ 100,00',
            '€ 1.334,50', 'VAT 9%', '€ 120,11', '€ 1.454,61'] as $needle) {
            $this->assertStringContainsString($needle, $text, "invoice text: {$needle}");
        }

        // With a loan device: a second invoice for the loan equipment; the earlier repair invoice file is replaced.
        // A job whose invoice is Open or Paid gets its invoices (re)made on every save, with the first invoice date kept.
        $this->api('PUT', "/api/admin/customer-jobs/{$id}", $job + ['invoiceStatus' => 'OPEN', 'loans' => [['brand' => 'Philips', 'model' => 'SimplyGo', 'deliveredOn' => '2026-12-02', 'cost' => '45,00']]])
            ->assertOk()->assertJsonPath('invoiced', true);
        $saved = $this->api('GET', "/api/admin/customer-jobs/{$id}")->assertOk();
        $this->assertNotNull($saved->json('loanInvoice.id'));
        $this->assertNotSame($repairId, $saved->json('repairInvoice.id'));
        // Saving with "No invoice yet" makes none; a new job saved as Open gets its invoice straight away.
        $this->api('PUT', "/api/admin/customer-jobs/{$id}", $job + ['invoiceStatus' => 'NONE'])->assertOk()->assertJsonPath('invoiced', false);
        $this->api('POST', "/api/admin/customer-accounts/{$anne->id}/jobs", $job + ['invoiceStatus' => 'OPEN'])->assertCreated()->assertJsonPath('invoiced', true);
        $this->api('PUT', "/api/admin/customer-jobs/{$id}", $job + ['invoiceStatus' => 'OPEN', 'loans' => [['brand' => 'Philips', 'model' => 'SimplyGo', 'deliveredOn' => '2026-12-02', 'cost' => '45,00']]])->assertOk();
        $r = $this->api('POST', "/api/admin/customer-jobs/{$id}/invoices")->assertOk();
        $this->assertNotSame($repairId, $r->json('repairInvoice.id'));
        $this->assertNull(\App\Models\CustomerFile::find($repairId));
        $loanText = $this->pdfText($this->get($r->json('loanInvoice.url'), ['Origin' => config('fermeditech.web_origin')])->assertOk()->getContent());
        foreach (['Loan equipment', 'Philips SimplyGo', 'Delivered on 02-12-2026', '€ 45,00', 'VAT 21%', '€ 9,45', '€ 54,45'] as $needle) {
            $this->assertStringContainsString($needle, $loanText, "loan invoice text: {$needle}");
        }

        // The customer sees and downloads both invoices; another customer cannot.
        $this->signOut();
        $this->signIn($anne, 'Correct-Horse-9!', 'customer')->assertOk();
        $mine = $this->api('GET', "/api/customer/jobs/{$id}")->assertOk();
        $this->assertNotNull($mine->json('repairInvoice.url'));
        $this->api('GET', $mine->json('loanInvoice.url'))->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->signOut();
        $this->signIn($bob, 'Correct-Horse-9!', 'customer')->assertOk();
        $this->api('GET', $mine->json('repairInvoice.url'))->assertNotFound();
    }

    public function test_personal_accounts_see_only_their_own_repairs(): void
    {
        $c = $this->customer();
        $anne = $this->makeUser(['email' => 'anne@personal.test', 'type' => 'CUSTOMER', 'name' => 'Anne']);
        $bob = $this->makeUser(['email' => 'bob@personal.test', 'type' => 'CUSTOMER', 'name' => 'Bob']);
        $member = $this->customerUser($c['o']);

        // Admin: only accounts without a customer are personal accounts.
        $this->signIn($this->makeUser())->assertOk();
        $list = collect($this->api('GET', '/api/admin/customer-accounts')->assertOk()->json('items'))->pluck('email')->all();
        $this->assertEqualsCanonicalizing(['anne@personal.test', 'bob@personal.test'], $list);
        $this->api('GET', "/api/admin/customer-accounts/{$member->id}")->assertNotFound();
        $this->api('GET', '/api/admin/customer-accounts?q=bob')->assertJsonPath('items.0.email', 'bob@personal.test')->assertJsonCount(1, 'items');

        // A job for Anne: no branch needed; files are Anne's own.
        $pdf = $this->api('POST', "/api/admin/customer-accounts/{$anne->id}/files", ['file' => UploadedFile::fake()->createWithContent('werkbon.pdf', "%PDF-1.4\n%test\n")])->assertCreated()->json('id');
        $orgPdf = $this->api('POST', "/api/admin/customers/{$c['o']->id}/files", ['file' => UploadedFile::fake()->createWithContent('org.pdf', "%PDF-1.4\n%org\n")])->assertCreated()->json('id');
        $bobPdf = $this->api('POST', "/api/admin/customer-accounts/{$bob->id}/files", ['file' => UploadedFile::fake()->createWithContent('bob.pdf', "%PDF-1.4\n%bob\n")])->assertCreated()->json('id');
        $job = ['orderNumber' => 'P-1', 'status' => 'IN_REPAIR', 'pickupDate' => '2026-12-01', 'items' => [['brand' => 'Inogen', 'serialNumber' => 'P1']]];
        // Files of a customer or of another person cannot be used.
        $this->api('POST', "/api/admin/customer-accounts/{$anne->id}/jobs", $job + ['workOrderFileId' => $orgPdf])->assertStatus(400)->assertJsonPath('error.details.0.path', 'workOrderFileId');
        $this->api('POST', "/api/admin/customer-accounts/{$anne->id}/jobs", $job + ['workOrderFileId' => $bobPdf])->assertStatus(400);
        $jobId = $this->api('POST', "/api/admin/customer-accounts/{$anne->id}/jobs", $job + ['workOrderFileId' => $pdf, 'notify' => true])->assertCreated()->assertJsonPath('notified', 1)->assertJsonPath('orderNumber', '1001')->json('id');
        // The next job gets the next number; editing keeps the number.
        $this->api('POST', "/api/admin/customer-accounts/{$bob->id}/jobs", ['items' => []])->assertCreated()->assertJsonPath('orderNumber', '1002');
        $this->assertSame(1, EmailLog::where('recipient', 'anne@personal.test')->where('template_key', 'customer.job_update_personal')->count());
        $this->api('GET', "/api/admin/customer-jobs/{$jobId}")->assertOk()->assertJsonPath('organization', null)->assertJsonPath('owner.email', 'anne@personal.test')->assertJsonPath('location', null)->assertJsonPath('orderNumber', '1001');
        $this->api('PUT', "/api/admin/customer-jobs/{$jobId}", array_merge($job, ['status' => 'DELIVERED', 'workOrderFileId' => $pdf]))->assertOk();
        $this->assertSame('1001', CustomerRepairJob::find($jobId)->order_number);
        $this->api('GET', "/api/admin/customer-accounts/{$anne->id}")->assertJsonPath('jobs', 1)->assertJsonPath('repairs.0.status', 'DELIVERED');
        // Name and phone; the password e-mail no longer exists.
        $this->api('PUT', "/api/admin/customer-accounts/{$anne->id}", ['name' => 'Anne de Vries', 'phone' => '0612345678'])->assertOk();
        $this->api('POST', "/api/admin/customer-accounts/{$anne->id}/invite")->assertNotFound();
        $this->signOut();

        // Anne signs in and sees only her own job and file; no branches, nothing of the customer or of Bob.
        $this->signIn($anne, area: 'customer')->assertOk();
        $this->api('GET', '/api/customer/me')->assertOk()->assertJsonPath('personal', true)->assertJsonPath('organization', null);
        $this->api('GET', '/api/customer/dashboard')->assertOk()->assertJsonCount(1, 'jobs')->assertJsonPath('jobs.0.orderNumber', '1001')->assertJsonPath('totals.devices', 1);
        $this->api('GET', "/api/customer/jobs/{$jobId}")->assertOk()->assertJsonPath('location', null)->assertJsonPath('workOrder.id', $pdf);
        $this->api('GET', "/api/customer/files/{$pdf}")->assertOk();
        $this->api('GET', "/api/customer/files/{$bobPdf}")->assertNotFound();
        $this->api('GET', "/api/customer/files/{$orgPdf}")->assertNotFound();
        $this->api('GET', "/api/customer/jobs/{$c['ja']->id}")->assertNotFound();
        $this->api('GET', '/api/customer/locations')->assertOk()->assertJsonPath('items', []);
        $this->api('GET', "/api/customer/locations/{$c['a']->id}")->assertNotFound();
        $this->api('GET', '/api/admin/customer-accounts')->assertStatus(403);
        $this->signOut();

        // Bob sees nothing of Anne.
        $this->signIn($bob, area: 'customer')->assertOk();
        $this->api('GET', '/api/customer/dashboard')->assertOk()->assertJsonCount(1, 'jobs')->assertJsonPath('jobs.0.orderNumber', '1002');
        $this->api('GET', "/api/customer/jobs/{$jobId}")->assertNotFound();
        $this->api('GET', "/api/customer/files/{$pdf}")->assertNotFound();
        $this->signOut();

        // The customer's own account still sees the customer's jobs, not Anne's.
        $this->signIn($member, area: 'customer')->assertOk();
        $this->api('GET', '/api/customer/me')->assertJsonPath('personal', false)->assertJsonPath('organization.name', 'Axion Continu');
        $this->api('GET', '/api/customer/dashboard')->assertJsonCount(2, 'jobs');
        $this->api('GET', "/api/customer/jobs/{$jobId}")->assertNotFound();
        $this->signOut();

        // A new password from the admin signs Anne out and the old one stops working.
        $this->signIn($this->makeUser())->assertOk();
        $this->api('PUT', "/api/admin/customer-accounts/{$anne->id}", ['name' => 'Anne de Vries', 'password' => 'anne-nieuw'])->assertOk();
        $this->signOut();
        $this->signIn($anne, area: 'customer')->assertStatus(401);
        $this->signIn($anne, 'anne-nieuw', 'customer')->assertOk();
    }

    public function test_customers_list_merges_requests_accounts_and_organisations_and_jobs_list_all_repairs(): void
    {
        $c = $this->customer();
        $anne = User::create(['type' => 'CUSTOMER', 'email' => 'anne@personal.test', 'name' => 'Anne', 'password_hash' => Password::hash('Correct-Horse-9!'), 'is_active' => true]);
        CustomerAccessRequest::create(['name' => 'Anne', 'email' => 'anne@personal.test', 'status' => 'APPROVED', 'user_id' => $anne->id, 'locale' => 'en']);
        CustomerAccessRequest::create(['name' => 'Piet', 'email' => 'piet@new.test', 'status' => 'PENDING', 'locale' => 'en']);
        CustomerAccessRequest::create(['name' => 'Rik', 'email' => 'rik@no.test', 'status' => 'REJECTED', 'locale' => 'en', 'rejection_reason' => 'Unknown']);
        CustomerRepairJob::create(['owner_user_id' => $anne->id, 'order_number' => '1001', 'status' => 'IN_REPAIR']);
        $this->signIn($this->makeUser())->assertOk();

        $d = $this->api('GET', '/api/admin/customer-directory')->assertOk();
        $byName = collect($d->json('items'))->keyBy('name');
        $this->assertEqualsCanonicalizing(['Piet', 'Rik', 'Anne'], $byName->keys()->all()); // organisations are not customers any more
        $this->assertSame('PENDING', $byName['Piet']['status']);
        $this->assertSame('PENDING', $d->json('items.0.status')); // new requests first
        $this->assertSame(['request', 'REJECTED'], [$byName['Rik']['kind'], $byName['Rik']['status']]);
        $this->assertSame(['person', 'ACTIVE', 1], [$byName['Anne']['kind'], $byName['Anne']['status'], $byName['Anne']['jobs']]); // the approved request is the account
        $this->assertSame(1, collect($d->json('items'))->where('email', 'anne@personal.test')->count());
        $this->assertSame(1, $d->json('counts.PENDING'));
        $this->api('GET', '/api/admin/customer-directory?status=PENDING')->assertJsonCount(1, 'items')->assertJsonPath('items.0.request.email', 'piet@new.test');
        $this->api('GET', '/api/admin/customer-directory?q=axion')->assertJsonCount(0, 'items');

        $j = $this->api('GET', '/api/admin/repair-jobs')->assertOk();
        $this->assertSame(3, $j->json('total'));
        $this->api('GET', '/api/admin/repair-jobs?q=anne')->assertJsonCount(1, 'items')->assertJsonPath('items.0.customer.kind', 'person')->assertJsonPath('items.0.orderNumber', '1001');
        $this->api('GET', '/api/admin/repair-jobs?status=IN_REPAIR')->assertJsonCount(1, 'items');
        $this->api('GET', "/api/admin/repair-jobs?customer=person:{$anne->id}")->assertJsonCount(1, 'items')->assertJsonPath('customer.name', 'Anne')->assertJsonPath('counts.IN_REPAIR', 1);
        $this->api('GET', "/api/admin/repair-jobs?customer=organization:{$c['o']->id}")->assertJsonPath('total', 2)->assertJsonPath('customer.kind', 'organization');
        $this->api('GET', '/api/admin/repair-jobs?customer=person:'.Str::uuid())->assertNotFound();
        $names = collect($this->api('GET', '/api/admin/repair-job-customers')->assertOk()->json('items'))->pluck('name')->all();
        $this->assertSame(['Anne'], $names);
        $this->assertNotContains('Piet', $names);
    }

    public function test_pages_and_import(): void
    {
        $this->get('/customer')->assertOk()->assertSee('build/app.js', false);
        $this->get('/customer/login')->assertRedirect('/nl/klant/inloggen');

        Artisan::call('customers:import-axion', ['--with-jobs' => true]);
        Artisan::call('customers:import-axion', ['--with-jobs' => true]); // a second run adds nothing
        $o = CustomerOrganization::where('name', 'Axion Continu')->firstOrFail();
        $this->assertSame(12, CustomerLocation::where('organization_id', $o->id)->count());
        $this->assertSame(12, CustomerRepairJob::where('organization_id', $o->id)->count());
        $hadv = CustomerRepairJob::where('order_number', '5487236')->with('items')->firstOrFail();
        $this->assertSame(['1226589', '8096222', '666580'], $hadv->items->pluck('serial_number')->all());
    }

    private function requestAccess(array $over = []): TestResponse
    {
        return $this->api('POST', '/api/public/customer-access-requests', array_merge([
            'name' => 'Anne Dirkse', 'email' => 'Anne@Axion.test',
            'phone' => '030 264 66 68', 'message' => 'Graag toegang', 'locale' => 'nl', 'website' => '', 'startedAt' => (int) (microtime(true) * 1000) - 10000,
        ], $over));
    }

    public function test_access_requests_from_the_website(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class); // more than 5 requests in this test
        // Spam (honeypot or too fast) is answered like a success but not stored.
        $this->requestAccess(['website' => 'http://spam'])->assertCreated();
        $this->requestAccess(['startedAt' => (int) (microtime(true) * 1000)])->assertCreated();
        $this->assertSame(0, CustomerAccessRequest::count());

        $this->requestAccess()->assertCreated();
        // One request per e-mail address (any capitals); the first one stays as it was.
        $this->requestAccess(['message' => 'Nogmaals', 'email' => 'ANNE@axion.test'])->assertStatus(409)->assertJsonPath('error.code', 'REQUEST_EXISTS')->assertJsonPath('error.details.0.path', 'email');
        $this->assertSame(1, CustomerAccessRequest::count());
        $this->assertSame('Graag toegang', CustomerAccessRequest::first()->message);
        $this->assertNull(CustomerAccessRequest::first()->organization_name); // the form no longer asks for it
        $this->assertSame(1, EmailLog::where('recipient', 'anne@axion.test')->where('template_key', 'customer.access_received')->count());
        $this->requestAccess(['email' => 'nope'])->assertStatus(400);

        // Nothing is granted until an admin approves: the person cannot sign in.
        $this->assertNull(User::where('email', 'anne@axion.test')->first());

        $c = $this->customer();
        $this->signIn($this->makeUser())->assertOk();
        $list = $this->api('GET', '/api/admin/customer-access-requests')->assertOk();
        $list->assertJsonPath('items.0.email', 'anne@axion.test')->assertJsonPath('items.0.organization', '')->assertJsonPath('counts.PENDING', 1);
        $id = $list->json('items.0.id');
        // Approved as a personal account: no customer, no branch; the approval e-mail is sent.
        $this->api('POST', "/api/admin/customer-access-requests/{$id}/approve")->assertOk();
        $this->api('POST', "/api/admin/customer-access-requests/{$id}/approve")->assertStatus(409);
        $u = User::where('email', 'anne@axion.test')->firstOrFail();
        $this->assertSame('CUSTOMER', $u->type);
        $this->assertNull(CustomerUser::find($u->id));
        $this->api('GET', '/api/admin/customer-access-requests')->assertJsonPath('items.0.accountId', $u->id)->assertJsonPath('items.0.customer', null);
        // The approval e-mail: its button opens the set-password page with the address filled in.
        $approved = EmailLog::where('recipient', 'anne@axion.test')->where('template_key', 'customer.access_approved')->firstOrFail();
        $this->assertStringEndsWith('/en/customer/forgot-password?email=anne%40axion.test', (string) ((array) $approved->payload)['actionUrl']);
        $this->assertSame(0, EmailLog::where('recipient', 'anne@axion.test')->where('template_key', 'customer.invite')->count());
        // An address with an account cannot register again.
        $this->signOut();
        $this->requestAccess()->assertStatus(409)->assertJsonPath('error.code', 'EMAIL_REGISTERED');
        $this->signIn($this->makeUser())->assertOk();

        // Another request is approved (no customer is made); a third one is rejected.
        $this->signOut();
        $this->requestAccess(['email' => 'jan@nieuw.test'])->assertCreated();
        $this->requestAccess(['email' => 'x@spam.test'])->assertCreated();
        $this->signIn($this->makeUser())->assertOk();
        $pending = collect($this->api('GET', '/api/admin/customer-access-requests?status=PENDING')->json('items'))->keyBy('email');
        $orgs = CustomerOrganization::count();
        $this->api('POST', "/api/admin/customer-access-requests/{$pending['jan@nieuw.test']['id']}/approve")->assertOk();
        $this->assertSame($orgs, CustomerOrganization::count());
        $this->assertSame(1, EmailLog::where('recipient', 'jan@nieuw.test')->where('template_key', 'customer.access_approved')->count());
        // Rejecting needs a reason; it is stored, shown in the list and e-mailed.
        $this->api('POST', "/api/admin/customer-access-requests/{$pending['x@spam.test']['id']}/reject")->assertStatus(400)->assertJsonPath('error.details.0.path', 'reason');
        $this->api('POST', "/api/admin/customer-access-requests/{$pending['x@spam.test']['id']}/reject", ['reason' => '  '])->assertStatus(400);
        $this->assertSame('PENDING', CustomerAccessRequest::find($pending['x@spam.test']['id'])->status);
        $this->api('POST', "/api/admin/customer-access-requests/{$pending['x@spam.test']['id']}/reject", ['reason' => 'We could not confirm that you work for one of our customers.'])->assertOk();
        $this->assertSame('We could not confirm that you work for one of our customers.', CustomerAccessRequest::find($pending['x@spam.test']['id'])->rejection_reason);
        $this->assertSame('We could not confirm that you work for one of our customers.', (string) ((array) EmailLog::where('recipient', 'x@spam.test')->where('template_key', 'customer.access_rejected')->value('payload'))['reason']);
        $this->assertNull(User::where('email', 'x@spam.test')->first());
        $this->assertSame(1, EmailLog::where('recipient', 'x@spam.test')->where('template_key', 'customer.access_rejected')->count());
        $this->signOut();
        $this->requestAccess(['email' => 'x@spam.test'])->assertStatus(409)->assertJsonPath('error.code', 'REQUEST_EXISTS');
        $this->signIn($this->makeUser())->assertOk();
        $this->api('GET', '/api/admin/customer-access-requests?status=PENDING')->assertJsonPath('items', [])->assertJsonPath('total', 0);
        $this->api('GET', '/api/admin/customer-access-requests')->assertJsonPath('total', 3)->assertJsonPath('counts.APPROVED', 2)->assertJsonPath('counts.REJECTED', 1);
        $this->api('GET', '/api/admin/customer-access-requests?q=nieuw')->assertJsonPath('total', 1)->assertJsonPath('items.0.email', 'jan@nieuw.test');
        // Requests are never deleted: handled ones stay on record.
        $this->api('DELETE', "/api/admin/customer-access-requests/{$pending['x@spam.test']['id']}")->assertNotFound();
        $this->assertSame(3, CustomerAccessRequest::count());
        // Customer-portal e-mails are always English, even for a Dutch request.
        $this->assertGreaterThan(0, EmailLog::where('template_key', 'like', 'customer.%')->count());
        $this->assertSame(0, EmailLog::where('template_key', 'like', 'customer.%')->where('locale', '!=', 'en')->count());
    }

    public function test_too_many_form_requests_get_the_rate_limit_message(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->requestAccess(['email' => "p{$i}@x.test"])->assertCreated();
        }
        $this->requestAccess(['email' => 'p6@x.test'])->assertStatus(429)->assertJsonPath('error.code', 'RATE_LIMITED');
    }
}

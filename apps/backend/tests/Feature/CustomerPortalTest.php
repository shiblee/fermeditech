<?php

namespace Tests\Feature;

use App\Models\AuthToken;
use App\Models\CustomerLocation;
use App\Models\CustomerOrganization;
use App\Models\CustomerRepairJob;
use App\Models\CustomerUser;
use App\Models\EmailLog;
use App\Models\Manufacturer;
use App\Models\User;
use App\Support\Password;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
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
        ])->assertCreated()->json('id');
        $this->api('POST', "/api/admin/customers/{$id}/jobs", ['locationId' => $loc, 'pickupDate' => '2026-06-20', 'deliveryDate' => '2026-05-20'])
            ->assertStatus(400)->assertJsonPath('error.details.0.path', 'deliveryDate');
        $this->api('GET', "/api/admin/customer-jobs/{$job}")->assertOk()->assertJsonPath('items.0.serialNumber', '1226589')->assertJsonPath('loans.0.brand', 'Inogen')
            ->assertJsonPath('workOrder.name', 'werkbon.pdf');

        $userId = $this->api('POST', "/api/admin/customers/{$id}/users", ['name' => 'Anne', 'email' => 'Anne@Axion.test', 'sendInvite' => true])->assertCreated()->json('id');
        $this->assertSame('customer.invite', EmailLog::where('recipient', 'anne@axion.test')->value('template_key'));
        $this->api('POST', "/api/admin/customers/{$id}/users", ['name' => 'Dup', 'email' => 'anne@axion.test'])->assertStatus(409);
        $this->api('PUT', "/api/admin/customer-users/{$userId}", ['name' => 'Anne', 'email' => 'anne@axion.test', 'password' => 'Correct-Horse-9!'])->assertOk();
        $this->api('PUT', "/api/admin/customer-jobs/{$job}", ['locationId' => $loc, 'orderNumber' => '5487236', 'status' => 'DELIVERED', 'invoiceStatus' => 'PAID', 'workOrderFileId' => $file['id'],
            'items' => [['brand' => 'Visionaire', 'model' => '5']], 'notify' => true])->assertOk()->assertJsonPath('notified', 1);
        $this->api('DELETE', "/api/admin/customer-locations/{$loc}")->assertStatus(409);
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
        $log = EmailLog::where('recipient', $u->email)->firstOrFail();
        $this->assertSame('customer.password_code', $log->template_key);
        $code = (string) ((array) $log->payload)['code'];
        $this->api('POST', '/api/auth/manufacturer/password/verify-code', ['email' => $u->email, 'code' => $code])->assertStatus(400);
        $token = $this->api('POST', '/api/auth/customer/password/verify-code', ['email' => $u->email, 'code' => $code])->assertOk()->json('token');
        $this->api('POST', '/api/auth/password/reset', ['token' => $token, 'password' => 'New-Strong-Pass-7!'])->assertOk();
        $this->assertTrue(Password::verify($u->fresh()->password_hash, 'New-Strong-Pass-7!'));
        $this->signIn($u, 'New-Strong-Pass-7!', 'customer')->assertOk();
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
}

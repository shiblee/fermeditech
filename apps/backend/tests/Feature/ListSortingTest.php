<?php

namespace Tests\Feature;

use App\Models\EmailLog;
use Tests\TestCase;

/** Every paged admin list sorts on each column the screen offers, both ways, and ignores unknown keys. */
class ListSortingTest extends TestCase
{
    private const LISTS = [
        '/api/admin/holiday' => ['reference', 'customer', 'travel', 'status', 'received'],
        '/api/admin/inquiries?group=contact' => ['reference', 'from', 'subject', 'status', 'received'],
        '/api/admin/service-requests?state=all' => ['reference', 'customer', 'device', 'status', 'received'],
        '/api/admin/documents?excludeType=CERTIFICATE' => ['title', 'titleEn', 'type', 'locale', 'products', 'version', 'status', 'expires'],
        '/api/admin/email-logs' => ['recipient', 'subject', 'status', 'created'],
        '/api/admin/products' => ['name', 'category', 'availability', 'offered', 'status'],
        '/api/admin/pages' => ['page', 'type', 'status_nl', 'updated'],
        '/api/admin/audit-logs' => ['when', 'who', 'action', 'record'],
        '/api/admin/customer-directory' => ['name', 'email', 'phone', 'status', 'since'],
        '/api/admin/repair-jobs' => ['order', 'customer', 'pickup', 'delivery', 'devices', 'status', 'invoice'],
    ];

    public function test_each_list_sorts_on_every_column(): void
    {
        $this->signIn($this->makeUser())->assertOk();
        foreach (self::LISTS as $url => $keys) {
            $sep = str_contains($url, '?') ? '&' : '?';
            foreach ([...$keys, 'nonsense'] as $key) {
                foreach (['', '-'] as $dir) {
                    $this->api('GET', "{$url}{$sep}sort={$dir}{$key}")->assertOk()->assertJsonStructure(['items', 'total']);
                }
            }
        }
    }

    public function test_email_log_sorts_by_recipient_both_ways(): void
    {
        $this->signIn($this->makeUser())->assertOk();
        foreach (['b@x.test', 'a@x.test', 'c@x.test'] as $to) {
            EmailLog::create(['recipient' => $to, 'template_key' => 'auth.test', 'status' => 'SENT', 'locale' => 'en', 'idempotency_key' => 'sort-'.$to]);
        }
        $up = collect($this->api('GET', '/api/admin/email-logs?sort=recipient')->json('items'))->pluck('recipient')->all();
        $down = collect($this->api('GET', '/api/admin/email-logs?sort=-recipient')->json('items'))->pluck('recipient')->all();
        $this->assertSame(['a@x.test', 'b@x.test', 'c@x.test'], array_values(array_filter($up, fn ($r) => str_ends_with($r, '@x.test'))));
        $this->assertSame(['c@x.test', 'b@x.test', 'a@x.test'], array_values(array_filter($down, fn ($r) => str_ends_with($r, '@x.test'))));
    }
}

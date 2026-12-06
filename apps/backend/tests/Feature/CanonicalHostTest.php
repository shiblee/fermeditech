<?php

namespace Tests\Feature;

use Tests\TestCase;

class CanonicalHostTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->app->detectEnvironment(fn () => 'production');
        config(['fermeditech.web_origin' => 'https://www.fermeditech.nl']);
    }

    public function test_other_domains_and_http_forward_to_the_main_address(): void
    {
        $this->get('https://fermeditech.com/en/products?sort=name')->assertStatus(301)->assertRedirect('https://www.fermeditech.nl/en/products?sort=name');
        $this->get('https://www.fermeditech.com/nl')->assertRedirect('https://www.fermeditech.nl/nl');
        $this->get('https://fermeditech.nl/nl/contact')->assertRedirect('https://www.fermeditech.nl/nl/contact');
        $this->get('http://www.fermeditech.nl/nl')->assertStatus(301)->assertRedirect('https://www.fermeditech.nl/nl');
    }

    public function test_the_main_address_is_served(): void
    {
        $this->get('https://www.fermeditech.nl/api/health')->assertOk();
    }
}

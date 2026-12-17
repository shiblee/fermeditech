<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Customer portal: one access request per e-mail address (the form refuses a second one). Index only. */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE `customer_access_requests` ADD UNIQUE INDEX `customer_access_requests_email_key` (`email`), DROP INDEX `customer_access_requests_email_idx`');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE `customer_access_requests` ADD INDEX `customer_access_requests_email_idx` (`email`), DROP INDEX `customer_access_requests_email_key`');
    }
};

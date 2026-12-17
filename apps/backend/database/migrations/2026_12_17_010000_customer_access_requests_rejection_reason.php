<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Customer portal: the reason an admin gives when rejecting an access request (also e-mailed to the person). */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE `customer_access_requests` ADD COLUMN `rejection_reason` TEXT NULL AFTER `handled_at`');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE `customer_access_requests` DROP COLUMN `rejection_reason`');
    }
};

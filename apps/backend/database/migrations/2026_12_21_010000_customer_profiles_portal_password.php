<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Customer portal: the password the admin set for a customer account, kept encrypted so the admin can see it in the
 * Customers list. Cleared when the customer changes the password themselves. New column only.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE `customer_profiles` ADD COLUMN `portal_password` TEXT NULL AFTER `facility_manager`');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE `customer_profiles` DROP COLUMN `portal_password`');
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Customer portal: the request form no longer asks for the organisation; the admin picks the customer when approving. */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE `customer_access_requests` MODIFY `organization_name` VARCHAR(200) NULL');
    }

    public function down(): void
    {
        DB::statement("UPDATE `customer_access_requests` SET `organization_name` = '' WHERE `organization_name` IS NULL");
        DB::statement('ALTER TABLE `customer_access_requests` MODIFY `organization_name` VARCHAR(200) NOT NULL');
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Customer portal: address and contacts of a customer account (e.g. one care location): address, postal code,
 * city, contact person and facility manager. One row per CUSTOMER account. New table only.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement(<<<'SQL'
        CREATE TABLE `customer_profiles` (
            `user_id` CHAR(36) NOT NULL,
            `address` VARCHAR(200) NULL,
            `postal_code` VARCHAR(20) NULL,
            `city` VARCHAR(100) NULL,
            `contact_person` VARCHAR(200) NULL,
            `facility_manager` VARCHAR(200) NULL,
            `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            PRIMARY KEY (`user_id`),
            CONSTRAINT `customer_profiles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        SQL);
    }

    public function down(): void
    {
        DB::statement('DROP TABLE `customer_profiles`');
    }
};

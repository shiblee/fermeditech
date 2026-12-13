<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Customer portal: requests for access sent from the website, approved or rejected by an admin. New table only. */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement(<<<'SQL'
        CREATE TABLE `customer_access_requests` (
            `id` CHAR(36) NOT NULL,
            `organization_name` VARCHAR(200) NOT NULL,
            `branch` VARCHAR(200) NULL,
            `name` VARCHAR(200) NOT NULL,
            `email` VARCHAR(200) NOT NULL,
            `phone` VARCHAR(60) NULL,
            `message` TEXT NULL,
            `locale` VARCHAR(10) NOT NULL DEFAULT 'nl',
            `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
            `organization_id` CHAR(36) NULL,
            `user_id` CHAR(36) NULL,
            `handled_by` CHAR(36) NULL,
            `handled_at` DATETIME(3) NULL,
            `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            INDEX `customer_access_requests_status_idx`(`status`, `created_at`),
            INDEX `customer_access_requests_email_idx`(`email`),
            PRIMARY KEY (`id`)
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        SQL);
    }

    public function down(): void
    {
        DB::statement('DROP TABLE IF EXISTS `customer_access_requests`');
    }
};

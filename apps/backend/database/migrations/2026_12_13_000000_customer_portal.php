<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Customer portal (docs/19-customer-portal-plan.md): care organisations (e.g. Axion Continu) sign in at
 * /customer and follow the repairs of their equipment per branch. Only new tables, plus a third account type:
 * nothing existing changes.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement("ALTER TABLE `users` MODIFY `type` ENUM('ADMIN', 'MANUFACTURER', 'CUSTOMER') NOT NULL");

        DB::statement(<<<'SQL'
        CREATE TABLE `customer_organizations` (
            `id` CHAR(36) NOT NULL,
            `name` VARCHAR(200) NOT NULL,
            `email` VARCHAR(200) NULL,
            `phone` VARCHAR(60) NULL,
            `notes` TEXT NULL,
            `logo_file_id` CHAR(36) NULL,
            `loan_terms_file_id` CHAR(36) NULL,
            `is_active` BOOLEAN NOT NULL DEFAULT true,
            `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            UNIQUE INDEX `customer_organizations_name_key`(`name`),
            PRIMARY KEY (`id`)
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        SQL);

        DB::statement(<<<'SQL'
        CREATE TABLE `customer_locations` (
            `id` CHAR(36) NOT NULL,
            `organization_id` CHAR(36) NOT NULL,
            `name` VARCHAR(200) NOT NULL,
            `address` VARCHAR(200) NULL,
            `postcode` VARCHAR(20) NULL,
            `city` VARCHAR(120) NULL,
            `contact_name` VARCHAR(200) NULL,
            `phone` VARCHAR(60) NULL,
            `email` VARCHAR(200) NULL,
            `facility_manager` VARCHAR(200) NULL,
            `is_active` BOOLEAN NOT NULL DEFAULT true,
            `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            INDEX `customer_locations_organization_id_idx`(`organization_id`),
            PRIMARY KEY (`id`),
            CONSTRAINT `customer_locations_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `customer_organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        SQL);

        // A CUSTOMER account belongs to one organisation; location_id limits it to one branch (null = all branches).
        DB::statement(<<<'SQL'
        CREATE TABLE `customer_users` (
            `user_id` CHAR(36) NOT NULL,
            `organization_id` CHAR(36) NOT NULL,
            `location_id` CHAR(36) NULL,
            `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            INDEX `customer_users_organization_id_idx`(`organization_id`),
            PRIMARY KEY (`user_id`),
            CONSTRAINT `customer_users_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
            CONSTRAINT `customer_users_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `customer_organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
            CONSTRAINT `customer_users_location_id_fkey` FOREIGN KEY (`location_id`) REFERENCES `customer_locations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        SQL);

        // Work orders, invoices, photos, logos and loan terms: private files, only served after an access check.
        DB::statement(<<<'SQL'
        CREATE TABLE `customer_files` (
            `id` CHAR(36) NOT NULL,
            `organization_id` CHAR(36) NOT NULL,
            `storage_key` VARCHAR(191) NOT NULL,
            `original_name` VARCHAR(200) NOT NULL,
            `mime_type` VARCHAR(100) NOT NULL,
            `size_bytes` INTEGER NOT NULL,
            `uploaded_by` CHAR(36) NULL,
            `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            UNIQUE INDEX `customer_files_storage_key_key`(`storage_key`),
            INDEX `customer_files_organization_id_idx`(`organization_id`),
            PRIMARY KEY (`id`),
            CONSTRAINT `customer_files_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `customer_organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        SQL);

        DB::statement(<<<'SQL'
        CREATE TABLE `customer_repair_jobs` (
            `id` CHAR(36) NOT NULL,
            `organization_id` CHAR(36) NOT NULL,
            `location_id` CHAR(36) NOT NULL,
            `order_number` VARCHAR(60) NULL,
            `status` ENUM('PLANNED', 'PICKED_UP', 'IN_REPAIR', 'DELIVERED') NOT NULL DEFAULT 'PLANNED',
            `pickup_date` DATE NULL,
            `delivery_date` DATE NULL,
            `contact_name` VARCHAR(200) NULL,
            `contact_phone` VARCHAR(60) NULL,
            `invoice_status` ENUM('NONE', 'OPEN', 'PAID') NOT NULL DEFAULT 'NONE',
            `work_order_file_id` CHAR(36) NULL,
            `invoice_file_id` CHAR(36) NULL,
            `notes` TEXT NULL,
            `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            INDEX `customer_repair_jobs_organization_id_idx`(`organization_id`, `pickup_date`),
            INDEX `customer_repair_jobs_location_id_idx`(`location_id`),
            PRIMARY KEY (`id`),
            CONSTRAINT `customer_repair_jobs_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `customer_organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
            CONSTRAINT `customer_repair_jobs_location_id_fkey` FOREIGN KEY (`location_id`) REFERENCES `customer_locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        SQL);

        DB::statement(<<<'SQL'
        CREATE TABLE `customer_repair_items` (
            `id` CHAR(36) NOT NULL,
            `job_id` CHAR(36) NOT NULL,
            `brand` VARCHAR(120) NOT NULL,
            `model` VARCHAR(200) NULL,
            `serial_number` VARCHAR(120) NULL,
            `running_hours` VARCHAR(40) NULL,
            `work_performed` TEXT NULL,
            `photo_file_id` CHAR(36) NULL,
            `position` INTEGER NOT NULL DEFAULT 0,
            `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            INDEX `customer_repair_items_job_id_idx`(`job_id`, `position`),
            PRIMARY KEY (`id`),
            CONSTRAINT `customer_repair_items_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `customer_repair_jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        SQL);

        DB::statement(<<<'SQL'
        CREATE TABLE `customer_repair_loans` (
            `id` CHAR(36) NOT NULL,
            `job_id` CHAR(36) NOT NULL,
            `brand` VARCHAR(120) NOT NULL,
            `model` VARCHAR(200) NULL,
            `serial_number` VARCHAR(120) NULL,
            `delivered_on` DATE NULL,
            `returned_on` DATE NULL,
            `notes` TEXT NULL,
            `position` INTEGER NOT NULL DEFAULT 0,
            `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            INDEX `customer_repair_loans_job_id_idx`(`job_id`, `position`),
            PRIMARY KEY (`id`),
            CONSTRAINT `customer_repair_loans_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `customer_repair_jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        SQL);
    }

    public function down(): void
    {
        foreach (['customer_repair_loans', 'customer_repair_items', 'customer_repair_jobs', 'customer_files', 'customer_users', 'customer_locations', 'customer_organizations'] as $t) {
            DB::statement("DROP TABLE IF EXISTS `{$t}`");
        }
        DB::statement("DELETE FROM `users` WHERE `type` = 'CUSTOMER'");
        DB::statement("ALTER TABLE `users` MODIFY `type` ENUM('ADMIN', 'MANUFACTURER') NOT NULL");
    }
};

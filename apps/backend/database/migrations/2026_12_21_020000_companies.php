<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Companies (name + logo) that customer accounts belong to, e.g. a care organisation with several locations. */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement(<<<'SQL'
        CREATE TABLE `companies` (
            `id` CHAR(36) NOT NULL,
            `name` VARCHAR(200) NOT NULL,
            `logo_id` CHAR(36) NULL,
            `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            UNIQUE INDEX `companies_name_key`(`name`),
            PRIMARY KEY (`id`)
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        SQL);
        DB::statement('ALTER TABLE `customer_profiles` ADD COLUMN `company_id` CHAR(36) NULL AFTER `user_id`, ADD INDEX `customer_profiles_company_id_idx`(`company_id`), '
            .'ADD CONSTRAINT `customer_profiles_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE SET NULL ON UPDATE CASCADE');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE `customer_profiles` DROP FOREIGN KEY `customer_profiles_company_id_fkey`, DROP INDEX `customer_profiles_company_id_idx`, DROP COLUMN `company_id`');
        DB::statement('DROP TABLE `companies`');
    }
};

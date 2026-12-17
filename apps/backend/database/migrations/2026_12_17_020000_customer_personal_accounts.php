<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Customer portal: personal accounts. An approved access request makes a CUSTOMER account without a customer
 * organisation; the admin adds repair jobs (and their files) to that person directly. A job or file therefore
 * belongs either to an organisation (and a branch) or to one account (owner_user_id). Additive: existing rows keep
 * their organisation and branch.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE `customer_repair_jobs`
            MODIFY `organization_id` CHAR(36) NULL,
            MODIFY `location_id` CHAR(36) NULL,
            ADD COLUMN `owner_user_id` CHAR(36) NULL AFTER `location_id`,
            ADD INDEX `customer_repair_jobs_owner_user_id_idx` (`owner_user_id`, `pickup_date`),
            ADD CONSTRAINT `customer_repair_jobs_owner_user_id_fkey` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE');
        DB::statement('ALTER TABLE `customer_files`
            MODIFY `organization_id` CHAR(36) NULL,
            ADD COLUMN `owner_user_id` CHAR(36) NULL AFTER `organization_id`,
            ADD INDEX `customer_files_owner_user_id_idx` (`owner_user_id`),
            ADD CONSTRAINT `customer_files_owner_user_id_fkey` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE');
    }

    public function down(): void
    {
        DB::statement('DELETE FROM `customer_repair_jobs` WHERE `organization_id` IS NULL');
        DB::statement('DELETE FROM `customer_files` WHERE `organization_id` IS NULL');
        DB::statement('ALTER TABLE `customer_repair_jobs`
            DROP FOREIGN KEY `customer_repair_jobs_owner_user_id_fkey`, DROP INDEX `customer_repair_jobs_owner_user_id_idx`, DROP COLUMN `owner_user_id`,
            MODIFY `organization_id` CHAR(36) NOT NULL, MODIFY `location_id` CHAR(36) NOT NULL');
        DB::statement('ALTER TABLE `customer_files`
            DROP FOREIGN KEY `customer_files_owner_user_id_fkey`, DROP INDEX `customer_files_owner_user_id_idx`, DROP COLUMN `owner_user_id`,
            MODIFY `organization_id` CHAR(36) NOT NULL');
    }
};

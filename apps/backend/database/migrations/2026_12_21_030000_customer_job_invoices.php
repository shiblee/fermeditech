<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Repair jobs: a cost per repaired device and per loan device, and the two invoices made from them (PDF files). */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE `customer_repair_items` ADD COLUMN `cost` DECIMAL(10,2) NULL AFTER `work_performed`');
        DB::statement('ALTER TABLE `customer_repair_loans` ADD COLUMN `cost` DECIMAL(10,2) NULL AFTER `notes`');
        DB::statement('ALTER TABLE `customer_repair_jobs` ADD COLUMN `repair_invoice_file_id` CHAR(36) NULL AFTER `invoice_file_id`, '
            .'ADD COLUMN `loan_invoice_file_id` CHAR(36) NULL AFTER `repair_invoice_file_id`, ADD COLUMN `invoices_created_at` DATETIME(3) NULL AFTER `loan_invoice_file_id`');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE `customer_repair_jobs` DROP COLUMN `invoices_created_at`, DROP COLUMN `loan_invoice_file_id`, DROP COLUMN `repair_invoice_file_id`');
        DB::statement('ALTER TABLE `customer_repair_loans` DROP COLUMN `cost`');
        DB::statement('ALTER TABLE `customer_repair_items` DROP COLUMN `cost`');
    }
};

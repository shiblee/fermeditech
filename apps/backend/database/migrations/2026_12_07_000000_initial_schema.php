<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * The complete Fermeditech schema (55 tables), identical to the Node.js version's tables, so the data of an
 * existing installation can be imported unchanged. Source: database/schema/fermeditech.sql.
 */
return new class extends Migration
{
    public function up(): void
    {
        // One statement at a time, so that an error stops the migration instead of being skipped silently.
        $sql = preg_replace('/^--.*$/m', '', file_get_contents(database_path('schema/fermeditech.sql')));
        foreach (array_filter(array_map('trim', explode(";\n", $sql))) as $statement) {
            DB::statement($statement);
        }
    }

    public function down(): void
    {
        // Not reversible: drop the database instead.
    }
};

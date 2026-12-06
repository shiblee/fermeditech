<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

/** Human-readable references (INQ-2026-000123), atomic per prefix and year. Call inside a transaction. */
final class References
{
    public static function next(string $prefix): string
    {
        $year = (int) now()->format('Y');
        // LAST_INSERT_ID(expr) remembers the new value for this connection.
        DB::statement('INSERT INTO reference_counters (prefix, year, value) VALUES (?, ?, LAST_INSERT_ID(1)) ON DUPLICATE KEY UPDATE value = LAST_INSERT_ID(value + 1)', [$prefix, $year]);
        $value = (int) DB::selectOne('SELECT LAST_INSERT_ID() AS v')->v;

        return sprintf('%s-%d-%06d', $prefix, $year, $value);
    }
}

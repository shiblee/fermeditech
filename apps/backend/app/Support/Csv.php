<?php

namespace App\Support;

/** Minimal RFC 4180 CSV reader: quoted fields, embedded commas/quotes/newlines, ; or , delimiter (catalogue/csv.ts). */
final class Csv
{
    /** @return list<array<string,string>> rows keyed by lower-case column name */
    public static function rows(string $text): array
    {
        $src = preg_replace('/^\x{FEFF}/u', '', $text);
        $first = preg_split('/\r?\n/', $src, 2)[0] ?? '';
        $delimiter = substr_count($first, ';') > substr_count($first, ',') ? ';' : ',';
        $records = [];
        $field = '';
        $record = [];
        $quoted = false;
        $len = strlen($src);
        for ($i = 0; $i < $len; $i++) {
            $ch = $src[$i];
            if ($quoted) {
                if ($ch === '"' && ($src[$i + 1] ?? '') === '"') {
                    $field .= '"';
                    $i++;
                } elseif ($ch === '"') {
                    $quoted = false;
                } else {
                    $field .= $ch;
                }
            } elseif ($ch === '"') {
                $quoted = true;
            } elseif ($ch === $delimiter) {
                $record[] = $field;
                $field = '';
            } elseif ($ch === "\n" || $ch === "\r") {
                if ($ch === "\r" && ($src[$i + 1] ?? '') === "\n") {
                    $i++;
                }
                $record[] = $field;
                $field = '';
                if (array_filter($record, fn ($f) => $f !== '')) {
                    $records[] = $record;
                }
                $record = [];
            } else {
                $field .= $ch;
            }
        }
        $record[] = $field;
        if (array_filter($record, fn ($f) => $f !== '')) {
            $records[] = $record;
        }
        $header = array_shift($records);
        if (! $header) {
            return [];
        }
        $cols = array_map(fn ($h) => strtolower(trim($h)), $header);

        return array_map(function ($r) use ($cols) {
            $row = [];
            foreach ($cols as $i => $c) {
                $row[$c] = preg_replace("/^'(?=[=+\\-@])/", '', $r[$i] ?? '');
            }

            return $row;
        }, $records);
    }
}

<?php

namespace App\Models;

use DateTimeInterface;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model as Eloquent;

/**
 * Base model for the Fermeditech tables: UUIDv7 string keys, DATETIME(3) columns in UTC, and JSON output with
 * the field names and date format the Node.js version returned (toApi()).
 */
abstract class Model extends Eloquent
{
    use HasUuids;

    protected $guarded = [];

    /** Column => JSON field name (generated per model). */
    public const API_FIELDS = [];

    public function getDateFormat(): string
    {
        return 'Y-m-d H:i:s.v';
    }

    protected function serializeDate(DateTimeInterface $date): string
    {
        return self::iso($date);
    }

    /** 2026-12-06T12:09:41.961Z, or null. */
    public static function iso(?DateTimeInterface $date): ?string
    {
        return $date ? \Carbon\Carbon::instance($date)->utc()->format('Y-m-d\TH:i:s.v\Z') : null;
    }

    /**
     * The record as the Node.js API returned it: every column under its JSON name, dates as ISO strings, plus the
     * loaded relations (under their relation names). $except lists JSON names to leave out.
     */
    public function toApi(array $except = []): array
    {
        $out = [];
        foreach (static::API_FIELDS as $column => $name) {
            if (in_array($name, $except, true) || ! array_key_exists($column, $this->attributes)) {
                continue;
            }
            $value = $this->getAttribute($column);
            $out[$name] = $value instanceof DateTimeInterface ? self::iso($value) : $value;
        }
        foreach ($this->relations as $name => $related) {
            if (in_array($name, $except, true)) {
                continue;
            }
            $out[$name] = match (true) {
                $related instanceof Collection => $related->map(fn ($m) => $m->toApi())->all(),
                $related instanceof self => $related->toApi(),
                default => $related,
            };
        }

        return $out;
    }
}

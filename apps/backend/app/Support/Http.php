<?php

namespace App\Support;

use App\Exceptions\ApiError;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Request helpers shared by the controllers (as core/http.ts in the Node.js version). */
final class Http
{
    /** Validates a UUID route parameter. */
    public static function uuid(?string $value, string $name = 'id'): string
    {
        if (! is_string($value) || ! Str::isUuid($value)) {
            throw ApiError::badRequest("Invalid {$name}");
        }

        return $value;
    }

    /** ?page, ?pageSize (max 100), ?q, ?sort */
    public static function pagination(Request $request): array
    {
        $v = $request->validate([
            'page' => ['sometimes', 'integer', 'min:1'],
            'pageSize' => ['sometimes', 'integer', 'min:1', 'max:100'],
            'q' => ['sometimes', 'nullable', 'string', 'max:200'],
            'sort' => ['sometimes', 'nullable', 'string', 'max:40'],
        ]);
        $q = isset($v['q']) ? trim((string) $v['q']) : null;

        return ['page' => (int) ($v['page'] ?? 1), 'pageSize' => (int) ($v['pageSize'] ?? 25), 'q' => $q === '' ? null : $q, 'sort' => $v['sort'] ?? null];
    }

    /**
     * Applies ?sort ("name", or "-name" for descending) to a list query. $columns maps each sort key the
     * screen may send to a column (or a raw SQL expression, or a closure taking the query and "asc"/"desc").
     * Unknown keys are ignored. Rows with an empty value go last. Returns whether a sort was applied, so the
     * caller can fall back to (or append) its normal order.
     *
     * @param  array<string, string|\Closure>  $columns
     */
    public static function sort($query, ?string $sort, array $columns): bool
    {
        if (! $sort) {
            return false;
        }
        $dir = str_starts_with($sort, '-') ? 'desc' : 'asc';
        $col = $columns[ltrim($sort, '-')] ?? null;
        if ($col === null) {
            return false;
        }
        if ($col instanceof \Closure) {
            $col($query, $dir);
        } else {
            $expr = preg_match('/^[a-z_.]+$/', $col) ? $query->getQuery()->getGrammar()->wrap($col) : $col;
            $query->orderByRaw("({$expr}) IS NULL")->orderByRaw("{$expr} {$dir}");
        }

        return true;
    }

    public static function paged(array $items, int $total, int $page, int $pageSize): array
    {
        return ['items' => $items, 'total' => $total, 'page' => $page, 'pageSize' => $pageSize, 'pageCount' => max(1, (int) ceil($total / $pageSize))];
    }
}

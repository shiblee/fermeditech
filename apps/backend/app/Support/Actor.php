<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Http\Request;

final class Actor
{
    public static function id(Request $request): ?string
    {
        return AuthContext::of($request)?->user->id;
    }

    /** id => name for the given user ids. */
    public static function names(iterable $ids): array
    {
        $ids = array_values(array_unique(array_filter(is_array($ids) ? $ids : iterator_to_array($ids))));

        return $ids ? User::whereIn('id', $ids)->pluck('name', 'id')->all() : [];
    }

    public static function require(Request $request, string $permission): void
    {
        if (! AuthContext::of($request)?->can($permission)) {
            throw \App\Exceptions\ApiError::forbidden("Missing permission: {$permission}");
        }
    }
}

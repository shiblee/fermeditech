<?php

namespace App\Support;

use App\Models\Session;
use App\Models\User;
use Illuminate\Http\Request;

/** The signed-in account for this request (set by LoadSession). */
final class AuthContext
{
    /** @param list<string> $permissions */
    public function __construct(
        public readonly Session $session,
        public readonly User $user,
        public readonly bool $requiresMfa,
        public readonly array $permissions,
    ) {}

    public static function of(Request $request): ?self
    {
        $auth = $request->attributes->get('auth');

        return $auth instanceof self ? $auth : null;
    }

    public function mfaEnabled(): bool
    {
        return $this->user->mfa_enabled_at !== null;
    }

    public function can(string $permission): bool
    {
        return in_array($permission, $this->permissions, true);
    }

    /** The user as the API returns it (GET /api/auth/me). */
    public function userPayload(): array
    {
        $u = $this->user;

        return [
            'id' => $u->id,
            'email' => $u->email,
            'type' => $u->type,
            'name' => $u->name,
            'locale' => $u->locale,
            'mfaEnabled' => $this->mfaEnabled(),
            'emailVerified' => $u->email_verified_at !== null,
            'manufacturerId' => $u->manufacturer_id,
        ];
    }

    /** Every admin holds every permission; other account types hold none. */
    public static function permissionsFor(string $type): array
    {
        if ($type !== 'ADMIN') {
            return [];
        }
        $all = [];
        foreach (config('fermeditech.permission_modules') as $m) {
            foreach (config('fermeditech.permission_actions') as $a) {
                $all[] = "{$m}.{$a}";
            }
        }

        return $all;
    }

    public static function adminMfaRequired(string $type): bool
    {
        return $type === 'ADMIN' && config('fermeditech.admin_mfa_required');
    }
}

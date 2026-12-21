<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations;

/** Company, address and contacts of a CUSTOMER account: company, postal code, city, contact person, facility manager. */
class CustomerProfile extends Model
{
    protected $table = 'customer_profiles';

    protected $primaryKey = 'user_id';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $guarded = [];

    /** The fields, as column => JSON name. */
    public const FIELDS = ['company_id' => 'companyId', 'address' => 'address', 'postal_code' => 'postalCode', 'city' => 'city', 'contact_person' => 'contactPerson', 'facility_manager' => 'facilityManager'];

    public function uniqueIds(): array
    {
        return [];
    }

    public function company(): Relations\BelongsTo
    {
        return $this->belongsTo(Company::class, 'company_id', 'id');
    }

    public function user(): Relations\BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id', 'id');
    }

    /** The fields for the API ('' when not set). */
    public static function fieldsOf(?self $p): array
    {
        $out = [];
        foreach (self::FIELDS as $col => $key) {
            $out[$key] = (string) ($p?->{$col} ?? '');
        }

        return $out;
    }

    /** Saves the given fields (JSON names) for a user; empty values are stored as NULL. */
    public static function saveFor(string $userId, array $values): void
    {
        $row = [];
        foreach (self::FIELDS as $col => $key) {
            if (array_key_exists($key, $values)) {
                $v = trim((string) $values[$key]);
                $row[$col] = $v === '' ? null : $v;
            }
        }
        if ($row) {
            self::updateOrCreate(['user_id' => $userId], $row);
        }
    }

    /** Shortest password the admin may set (kept simple on purpose). */
    public const PASSWORD_MIN = 8;

    /** The password the admin set, or '' (none set, or the customer changed it since). */
    public static function passwordOf(string $userId): string
    {
        $enc = self::whereKey($userId)->value('portal_password');
        try {
            return $enc ? \App\Support\Crypto::decrypt($enc) : '';
        } catch (\Throwable) {
            return '';
        }
    }

    /** Sets the sign-in password of a customer account and keeps an encrypted copy for the admin. */
    public static function setPassword(User $u, string $password): void
    {
        $u->forceFill(['password_hash' => \App\Support\Password::hash($password), 'failed_login_count' => 0, 'locked_until' => null, 'is_active' => true])->save();
        self::updateOrCreate(['user_id' => $u->id], ['portal_password' => \App\Support\Crypto::encrypt($password)]);
    }

    /** The customer chose a new password themselves: the admin's copy no longer works, so it is removed. */
    public static function forgetPassword(string $userId): void
    {
        self::whereKey($userId)->update(['portal_password' => null]);
    }
}

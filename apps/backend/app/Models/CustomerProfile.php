<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations;

/** Address and contacts of a CUSTOMER account: address, postal code, city, contact person, facility manager. */
class CustomerProfile extends Model
{
    protected $table = 'customer_profiles';

    protected $primaryKey = 'user_id';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $guarded = [];

    /** The fields, as column => JSON name. */
    public const FIELDS = ['address' => 'address', 'postal_code' => 'postalCode', 'city' => 'city', 'contact_person' => 'contactPerson', 'facility_manager' => 'facilityManager'];

    public function uniqueIds(): array
    {
        return [];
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
}

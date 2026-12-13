<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations;

/** Links a CUSTOMER account to its organisation (and optionally to one branch). */
class CustomerUser extends Model
{
    const UPDATED_AT = null;

    protected $table = 'customer_users';

    protected $primaryKey = 'user_id';

    public $incrementing = false;

    protected $keyType = 'string';

    public function uniqueIds(): array
    {
        return [];
    }

    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }

    public function user(): Relations\BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id', 'id');
    }

    public function organization(): Relations\BelongsTo
    {
        return $this->belongsTo(CustomerOrganization::class, 'organization_id', 'id');
    }

    public function location(): Relations\BelongsTo
    {
        return $this->belongsTo(CustomerLocation::class, 'location_id', 'id');
    }
}

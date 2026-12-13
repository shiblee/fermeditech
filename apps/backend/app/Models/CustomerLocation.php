<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations;

/** A branch (vestiging) of a customer organisation. */
class CustomerLocation extends Model
{
    protected $table = 'customer_locations';

    protected function casts(): array
    {
        return ['is_active' => 'boolean', 'created_at' => 'datetime', 'updated_at' => 'datetime'];
    }

    public function organization(): Relations\BelongsTo
    {
        return $this->belongsTo(CustomerOrganization::class, 'organization_id', 'id');
    }

    public function jobs(): Relations\HasMany
    {
        return $this->hasMany(CustomerRepairJob::class, 'location_id', 'id');
    }
}

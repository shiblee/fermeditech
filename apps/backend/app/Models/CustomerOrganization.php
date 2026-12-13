<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations;

/** A customer of the repair service, e.g. a care organisation with several branches (customer portal). */
class CustomerOrganization extends Model
{
    protected $table = 'customer_organizations';

    protected function casts(): array
    {
        return ['is_active' => 'boolean', 'created_at' => 'datetime', 'updated_at' => 'datetime'];
    }

    public function locations(): Relations\HasMany
    {
        return $this->hasMany(CustomerLocation::class, 'organization_id', 'id');
    }

    public function jobs(): Relations\HasMany
    {
        return $this->hasMany(CustomerRepairJob::class, 'organization_id', 'id');
    }

    public function members(): Relations\HasMany
    {
        return $this->hasMany(CustomerUser::class, 'organization_id', 'id');
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations;

/** A repair round at one branch (or for one personal account): picked up, repaired and delivered back, with work order and invoice. */
class CustomerRepairJob extends Model
{
    protected $table = 'customer_repair_jobs';

    protected function casts(): array
    {
        return ['pickup_date' => 'date', 'delivery_date' => 'date', 'invoices_created_at' => 'datetime', 'created_at' => 'datetime', 'updated_at' => 'datetime'];
    }

    public function organization(): Relations\BelongsTo
    {
        return $this->belongsTo(CustomerOrganization::class, 'organization_id', 'id');
    }

    public function location(): Relations\BelongsTo
    {
        return $this->belongsTo(CustomerLocation::class, 'location_id', 'id');
    }

    /** The personal account the job belongs to (jobs without organisation). */
    public function owner(): Relations\BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_user_id', 'id');
    }

    public function items(): Relations\HasMany
    {
        return $this->hasMany(CustomerRepairItem::class, 'job_id', 'id')->orderBy('position');
    }

    public function loans(): Relations\HasMany
    {
        return $this->hasMany(CustomerRepairLoan::class, 'job_id', 'id')->orderBy('position');
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations;

/** One repaired device in a repair job. */
class CustomerRepairItem extends Model
{
    const UPDATED_AT = null;

    protected $table = 'customer_repair_items';

    protected function casts(): array
    {
        return ['position' => 'integer', 'created_at' => 'datetime'];
    }

    public function job(): Relations\BelongsTo
    {
        return $this->belongsTo(CustomerRepairJob::class, 'job_id', 'id');
    }
}

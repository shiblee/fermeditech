<?php

namespace App\Models;

/** A device lent to the customer while theirs is being repaired. */
class CustomerRepairLoan extends Model
{
    const UPDATED_AT = null;

    protected $table = 'customer_repair_loans';

    protected function casts(): array
    {
        return ['delivered_on' => 'date', 'returned_on' => 'date', 'position' => 'integer', 'created_at' => 'datetime'];
    }
}

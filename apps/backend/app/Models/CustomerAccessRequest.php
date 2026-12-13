<?php

namespace App\Models;

/** A request for access to the customer portal, sent from the website. */
class CustomerAccessRequest extends Model
{
    protected $table = 'customer_access_requests';

    protected function casts(): array
    {
        return ['handled_at' => 'datetime', 'created_at' => 'datetime', 'updated_at' => 'datetime'];
    }
}

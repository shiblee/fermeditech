<?php

namespace App\Models;

/** A private file of a customer organisation (work order, invoice, photo, logo, loan terms). */
class CustomerFile extends Model
{
    const UPDATED_AT = null;

    protected $table = 'customer_files';

    protected function casts(): array
    {
        return ['size_bytes' => 'integer', 'created_at' => 'datetime'];
    }
}

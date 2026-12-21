<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations;

/** A company that customer accounts belong to (name and logo). */
class Company extends Model
{
    protected $table = 'companies';

    protected function casts(): array
    {
        return ['created_at' => 'datetime', 'updated_at' => 'datetime'];
    }

    public function profiles(): Relations\HasMany
    {
        return $this->hasMany(CustomerProfile::class, 'company_id', 'id');
    }
}

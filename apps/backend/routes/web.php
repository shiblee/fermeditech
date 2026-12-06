<?php

use App\Http\Controllers\Api\FileController;
use Illuminate\Support\Facades\Route;

// Public uploaded files (images, manuals). On the server STORAGE_DIR/public can also be linked to public/media
// so the web server sends them directly; this route is the fallback.
Route::get('/media/{key}', [FileController::class, 'media'])->where('key', '[A-Za-z0-9_.-]+');

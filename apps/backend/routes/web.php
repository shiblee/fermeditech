<?php

use App\Http\Controllers\Api\FileController;
use App\Http\Controllers\Site\PageController;
use Illuminate\Support\Facades\Route;

// Public uploaded files (images, manuals). On the server STORAGE_DIR/public can also be linked to public/media
// so the web server sends them directly; this route is the fallback.
Route::get('/media/{key}', [FileController::class, 'media'])->where('key', '[A-Za-z0-9_.-]+');

// Admin panel and manufacturer area: the React screens (public/build/app.js) in one HTML shell.
Route::get('/manufacturer/login', fn (\Illuminate\Http\Request $r) => redirect($r->cookie('ft_lang') === 'en' ? '/en/manufacturer/login' : '/nl/fabrikant/inloggen'));
Route::get('/admin/{path?}', fn () => response()->view('app-shell', ['title' => 'Admin · Fermeditech']))->where('path', '.*');
Route::get('/customer/login', fn (\Illuminate\Http\Request $r) => redirect($r->cookie('ft_lang') === 'en' ? '/en/customer/login' : '/nl/klant/inloggen'));
Route::get('/customer/{path?}', fn () => response()->view('app-shell', ['title' => 'Klantenportaal · Fermeditech']))->where('path', '.*');
Route::get('/manufacturer/{path?}', fn () => response()->view('app-shell', ['title' => 'Manufacturer · Fermeditech']))->where('path', '.*');

Route::get('/robots.txt', [PageController::class, 'robotsTxt']);
Route::get('/sitemap.xml', [PageController::class, 'sitemap']);
Route::get('/', [PageController::class, 'root']);

// Catalogue (before the CMS pages): /nl/producten, /en/products, categories, products, compare, manuals.
// Each language's address is its own route (one shared pattern would let the last route replace the others).
$catalogue = \App\Http\Controllers\Site\CatalogueController::class;
foreach (['producten' => 'vergelijken', 'products' => 'compare'] as $segment => $compare) {
    Route::get("/{locale}/{$segment}", [$catalogue, 'listing'])->defaults('segment', $segment)->where('locale', '[a-z]{2}');
    Route::get("/{locale}/{$segment}/c/{category}", [$catalogue, 'listing'])->defaults('segment', $segment)->where('locale', '[a-z]{2}');
    Route::get("/{locale}/{$segment}/{$compare}", [$catalogue, 'compare'])->defaults('segment', $segment)->defaults('compare', $compare)->where('locale', '[a-z]{2}');
    Route::get("/{locale}/{$segment}/{slug}", [$catalogue, 'product'])->defaults('segment', $segment)->where('locale', '[a-z]{2}');
}
foreach (['handleidingen', 'manuals'] as $segment) {
    Route::get("/{locale}/{$segment}", [$catalogue, 'manuals'])->defaults('segment', $segment)->where('locale', '[a-z]{2}');
}

// Manufacturer sign-in pages: /nl/fabrikant/inloggen, /en/manufacturer/login, …
foreach (['fabrikant', 'manufacturer'] as $base) {
    Route::get("/{locale}/{$base}/{page}", [\App\Http\Controllers\Site\ManufacturerAuthController::class, 'show'])->defaults('base', $base)->where('locale', '[a-z]{2}');
}

// Customer portal sign-in pages: /nl/klant/inloggen, /en/customer/login, …
foreach (['klant', 'customer'] as $base) {
    Route::get("/{locale}/{$base}/{page}", [\App\Http\Controllers\Site\CustomerAuthController::class, 'show'])->defaults('base', $base)->where('locale', '[a-z]{2}');
}

// CMS pages: /nl, /nl/contact, /en/services/maintenance, … (catalogue routes are registered before this).
Route::get('/{locale}/{slug?}', [PageController::class, 'show'])->where(['locale' => '[a-z]{2}', 'slug' => '.*']);

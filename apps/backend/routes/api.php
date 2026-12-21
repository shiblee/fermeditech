<?php

use App\Http\Controllers\Admin\CompaniesController;
use App\Http\Controllers\Admin\CustomersController;
use App\Http\Controllers\Admin\DashboardController;
use App\Http\Controllers\Admin\DocumentsController;
use App\Http\Controllers\Admin\EmailController;
use App\Http\Controllers\Admin\HolidayController;
use App\Http\Controllers\Admin\InquiriesController;
use App\Http\Controllers\Admin\InventoryController;
use App\Http\Controllers\Admin\MediaController;
use App\Http\Controllers\Admin\PagesController;
use App\Http\Controllers\Admin\ProductsController;
use App\Http\Controllers\Admin\ServiceRequestsController;
use App\Http\Controllers\Admin\SiteController;
use App\Http\Controllers\Admin\TaxonomyController;
use App\Http\Controllers\Admin\UnitsController;
use App\Http\Controllers\Api\AccountsController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CustomerAccessController;
use App\Http\Controllers\Api\CustomerAreaController;
use App\Http\Controllers\Api\FileController;
use App\Http\Controllers\Api\ManufacturerAreaController;
use App\Http\Controllers\Api\PublicCatalogueController;
use App\Http\Controllers\Api\PublicController;
use App\Http\Controllers\Api\PublicFormsController;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

// All routes here are under /api (see bootstrap/app.php for the session, CSRF and header middleware).

Route::get('/health', function () {
    DB::select('SELECT 1');

    return response()->json(['status' => 'ok']);
});

Route::prefix('auth')->group(function () {
    Route::get('/captcha', [AuthController::class, 'captcha']);
    // Brute-force protection: per IP, plus the per-account lock-out.
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login');
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::middleware('auth.any')->group(function () {
        Route::post('/mfa/setup', [AuthController::class, 'mfaSetup']);
        Route::post('/mfa/verify', [AuthController::class, 'mfaVerify'])->middleware('throttle:mfa');
        Route::post('/password', [AuthController::class, 'changePassword']);
        Route::post('/email/change', [AccountsController::class, 'changeEmail'])->middleware('throttle:accounts5');
    });
    Route::post('/password/forgot', [AccountsController::class, 'forgot'])->middleware('throttle:accounts5');
    Route::post('/manufacturer/password/forgot', [AccountsController::class, 'manufacturerForgot'])->middleware('throttle:accounts5');
    Route::post('/manufacturer/password/verify-code', [AccountsController::class, 'verifyCode'])->middleware('throttle:accounts15');
    Route::post('/customer/password/forgot', [AccountsController::class, 'customerForgot'])->middleware('throttle:accounts5');
    Route::post('/customer/password/verify-code', [AccountsController::class, 'customerVerifyCode'])->middleware('throttle:accounts15');
    Route::post('/password/reset', [AccountsController::class, 'reset'])->middleware('throttle:accounts10');
    Route::post('/email/confirm', [AccountsController::class, 'confirmEmail'])->middleware('throttle:accounts10');
});

// The manufacturer area: signed-in manufacturers only.
Route::prefix('manufacturer')->middleware('manufacturer')->controller(ManufacturerAreaController::class)->group(function () {
    Route::get('/me', 'me');
    Route::get('/products', 'products');
    Route::get('/products/{id}', 'product');
    Route::get('/units/{id}', 'unit');
});

// The customer portal: signed-in accounts of a customer organisation only.
Route::prefix('customer')->middleware('customer')->controller(CustomerAreaController::class)->group(function () {
    Route::get('/me', 'me');
    Route::get('/dashboard', 'dashboard');
    Route::get('/jobs/{id}', 'job');
    Route::put('/jobs/{id}/status', 'updateJobStatus')->middleware('throttle:requests');
    Route::get('/locations', 'locations');
    Route::get('/locations/{id}', 'location');
    Route::get('/contact', 'contact');
    Route::get('/files/{id}', 'file');
});

Route::prefix('public')->group(function () {
    Route::get('/site', [PublicController::class, 'site']);
    Route::get('/languages', [PublicController::class, 'languages']);
    Route::get('/page', [PublicController::class, 'page']);
    Route::get('/sitemap', [PublicController::class, 'sitemap']);

    Route::get('/partner-logos', [PublicFormsController::class, 'partnerLogos']);
    Route::post('/inquiries', [PublicFormsController::class, 'inquiry'])->middleware('throttle:inquiries');
    Route::post('/service-requests', [PublicFormsController::class, 'serviceRequest'])->middleware('throttle:requests');
    Route::get('/holiday/destinations', [PublicFormsController::class, 'destinations']);
    Route::post('/holiday', [PublicFormsController::class, 'holiday'])->middleware('throttle:requests');
    Route::post('/customer-access-requests', [CustomerAccessController::class, 'store'])->middleware('throttle:requests');

    Route::prefix('catalogue')->controller(PublicCatalogueController::class)->group(function () {
        Route::get('/categories', 'categories');
        Route::get('/products', 'products');
        Route::get('/products/{slug}', 'product');
        Route::get('/compare', 'compare');
        Route::get('/featured', 'featured');
        Route::get('/manuals', 'manuals');
        Route::get('/certificates', 'certificates');
        Route::get('/supported', 'supported');
    });
});

// Private files: short-lived signed links only.
Route::get('/files/{key}', [FileController::class, 'private']);

/*
 * Admin API (/api/admin): signed-in admins only (two-factor when required). Each route names the permission it
 * needs; every admin holds all of them, the keys label the endpoints for the audit trail and tests.
 */
Route::prefix('admin')->middleware('admin')->group(function () {
    Route::controller(DashboardController::class)->group(function () {
        Route::get('/dashboard', 'dashboard')->middleware('permission:dashboard.view');
        Route::get('/audit-logs', 'audit')->middleware('permission:audit_logs.view');
        Route::get('/reports/monthly', 'monthly')->middleware('permission:reports.view');
        Route::get('/retention', 'retention')->middleware('permission:privacy.view');
        Route::put('/retention/{entity}', 'updateRetention')->middleware('permission:privacy.manage');
        Route::post('/retention/run', 'runRetention')->middleware('permission:privacy.manage');
    });
    Route::controller(SiteController::class)->group(function () {
        Route::get('/menus', 'menus')->middleware('permission:menus.view');
        Route::put('/menus/{key}', 'updateMenu')->middleware('permission:menus.edit');
        Route::get('/settings', 'settings')->middleware('permission:settings.view');
        Route::put('/settings/texts/{locale}', 'updateTexts')->middleware('permission:settings.edit');
        Route::put('/settings/{key}', 'updateSetting')->middleware('permission:settings.edit');
        Route::get('/languages', 'languages')->middleware('permission:languages.view');
        Route::put('/languages/{code}', 'updateLanguage')->middleware('permission:languages.manage');
        Route::get('/translations/strings', 'strings')->middleware('permission:translations.view');
        Route::put('/translations/strings', 'updateString')->middleware('permission:translations.edit');
    });
    Route::controller(EmailController::class)->group(function () {
        Route::get('/email-logs', 'logs')->middleware('permission:email_logs.view');
        Route::post('/email-logs/{id}/retry', 'retry')->middleware('permission:email_logs.manage');
        Route::get('/email-templates', 'templates')->middleware('permission:email_templates.view');
        Route::get('/email-templates/{key}', 'template')->middleware('permission:email_templates.view');
        Route::put('/email-templates/{key}/{locale}', 'updateTemplate')->middleware('permission:email_templates.edit');
        Route::delete('/email-templates/{key}/{locale}', 'resetTemplate')->middleware('permission:email_templates.edit');
        Route::post('/email-templates/{key}/{locale}/preview', 'preview')->middleware('permission:email_templates.view');
    });
    Route::controller(PagesController::class)->prefix('pages')->group(function () {
        Route::get('/', 'index')->middleware('permission:pages.view');
        Route::post('/', 'store')->middleware('permission:pages.create');
        Route::get('/{id}', 'show')->middleware('permission:pages.view');
        Route::put('/{id}', 'update')->middleware('permission:pages.manage');
        Route::delete('/{id}', 'destroy')->middleware('permission:pages.delete');
        Route::put('/{id}/translations/{locale}', 'translation')->middleware('permission:pages.edit');
        Route::post('/{id}/translations/{locale}/transition', 'transition')->middleware('permission:pages.edit');
        Route::post('/{id}/translations/{locale}/draft/publish', 'publishDraft')->middleware('permission:pages.publish');
        Route::delete('/{id}/translations/{locale}/draft', 'discardDraft')->middleware('permission:pages.edit');
        Route::post('/{id}/translations/{locale}/approve', 'approve')->middleware('permission:pages.approve');
        Route::get('/{id}/translations/{locale}/versions/{version}', 'version')->middleware('permission:pages.view');
        Route::post('/{id}/translations/{locale}/versions/{version}/restore', 'restore')->middleware('permission:pages.edit');
        Route::post('/{id}/translations/{locale}/ai-translate', 'aiTranslate')->middleware('permission:pages.edit');
    });
    Route::controller(MediaController::class)->prefix('media')->group(function () {
        Route::get('/', 'index')->middleware('permission:media.view');
        Route::post('/', 'store')->middleware('permission:media.create');
        Route::put('/{id}', 'update')->middleware('permission:media.edit');
        Route::delete('/{id}', 'destroy')->middleware('permission:media.delete');
    });
    Route::controller(ProductsController::class)->prefix('products')->group(function () {
        Route::get('/', 'index')->middleware('permission:products.view');
        Route::post('/', 'store')->middleware('permission:products.create');
        Route::post('/bulk', 'bulk')->middleware('permission:products.edit');
        Route::post('/import', 'import')->middleware('permission:products.import');
        Route::get('/{id}', 'show')->middleware('permission:products.view');
        Route::put('/{id}', 'update')->middleware('permission:products.manage');
        Route::put('/{id}/translations/{locale}', 'translation')->middleware('permission:products.edit');
        Route::put('/{id}/images', 'images')->middleware('permission:products.manage');
        Route::put('/{id}/documents', 'documents')->middleware('permission:products.manage');
        Route::put('/{id}/specs', 'specs')->middleware('permission:products.manage');
        Route::put('/{id}/related', 'related')->middleware('permission:products.manage');
    });
    Route::controller(TaxonomyController::class)->group(function () {
        Route::get('/categories', 'categories')->middleware('permission:categories.view');
        Route::post('/categories', 'storeCategory')->middleware('permission:categories.create');
        Route::put('/categories/{id}', 'updateCategory')->middleware('permission:categories.edit');
        Route::get('/manufacturers', 'manufacturers')->middleware('permission:manufacturers.view');
        Route::post('/manufacturers', 'storeManufacturer')->middleware('permission:manufacturers.create');
        Route::put('/manufacturers/{id}', 'updateManufacturer')->middleware('permission:manufacturers.edit');
        Route::get('/attributes', 'attributes')->middleware('permission:attributes.view');
        Route::post('/attributes', 'storeAttribute')->middleware('permission:attributes.create');
        Route::put('/attributes/{id}', 'updateAttribute')->middleware('permission:attributes.edit');
    });
    Route::controller(DocumentsController::class)->prefix('documents')->group(function () {
        Route::get('/', 'index')->middleware('permission:documents.view');
        Route::post('/', 'store')->middleware('permission:documents.create');
        Route::put('/{id}', 'update')->middleware('permission:documents.edit');
        Route::post('/{id}/versions', 'version')->middleware('permission:documents.edit');
        Route::delete('/{id}', 'destroy')->middleware('permission:documents.delete');
    });
    Route::controller(InventoryController::class)->prefix('inventory')->group(function () {
        Route::get('/units', 'index')->middleware('permission:inventory.view');
        Route::post('/units', 'store')->middleware('permission:inventory.create');
        Route::put('/units/{id}', 'update')->middleware('permission:inventory.edit');
        Route::get('/units/{id}/movements', 'movements')->middleware('permission:inventory.view');
    });
    Route::controller(UnitsController::class)->prefix('assignments')->group(function () {
        Route::get('/units/{id}', 'unit')->middleware('permission:inventory.view');
        Route::post('/units/{id}/assign', 'assign')->middleware('permission:inventory.assign');
        Route::post('/units/{id}/return', 'return')->middleware('permission:inventory.assign');
        Route::put('/units/{id}/expected-return', 'expectedReturn')->middleware('permission:inventory.assign');
        Route::post('/units/{id}/notes', 'note')->middleware('permission:inventory.edit');
        Route::get('/products/{id}', 'product')->middleware('permission:inventory.view');
        Route::post('/insights', 'insights')->middleware(['permission:inventory.view', 'throttle:ai']);
        Route::post('/ask', 'ask')->middleware(['permission:inventory.view', 'throttle:ai']);
    });
    Route::controller(InquiriesController::class)->prefix('inquiries')->group(function () {
        Route::get('/', 'index')->middleware('permission:inquiries.view');
        Route::get('/{id}', 'show')->middleware('permission:inquiries.view');
        Route::put('/{id}/status', 'status')->middleware('permission:inquiries.edit');
    });
    Route::controller(ServiceRequestsController::class)->prefix('service-requests')->group(function () {
        Route::get('/', 'index');
        Route::post('/', 'store');
        Route::get('/{id}', 'show');
        Route::post('/{id}/transition', 'transition');
        Route::put('/{id}', 'update');
    });
    Route::controller(CustomersController::class)->group(function () {
        Route::get('/customers', 'index');
        Route::post('/customers', 'store');
        Route::get('/customers/{id}', 'show');
        Route::put('/customers/{id}', 'update');
        Route::delete('/customers/{id}', 'destroy');
        Route::post('/customers/{id}/files', 'upload');
        Route::post('/customers/{id}/locations', 'storeLocation');
        Route::post('/customers/{id}/users', 'storeUser');
        Route::post('/customers/{id}/jobs', 'storeJob');
        Route::get('/customer-files/{fileId}', 'file');
        Route::get('/customer-access-requests', 'accessRequests');
        Route::post('/customer-access-requests/{requestId}/approve', 'approveAccess');
        Route::post('/customer-access-requests/{requestId}/reject', 'rejectAccess');
        Route::put('/customer-locations/{locationId}', 'updateLocation');
        Route::delete('/customer-locations/{locationId}', 'destroyLocation');
        Route::put('/customer-users/{userId}', 'updateUser');
        Route::delete('/customer-users/{userId}', 'destroyUser');
        Route::get('/customer-jobs/{jobId}', 'showJob');
        Route::put('/customer-jobs/{jobId}', 'updateJob');
        Route::post('/customer-jobs/{jobId}/invoices', 'createInvoices');
        Route::get('/customer-accounts', 'accounts');
        Route::post('/customer-accounts', 'storeAccount');
        Route::get('/customer-directory', 'customerDirectory');
        Route::get('/repair-jobs', 'allJobs');
        Route::get('/repair-job-customers', 'jobCustomers');
        Route::get('/customer-accounts/{userId}', 'account');
        Route::put('/customer-accounts/{userId}', 'updateAccount');
        Route::post('/customer-accounts/{userId}/files', 'uploadAccountFile');
        Route::post('/customer-accounts/{userId}/jobs', 'storeAccountJob');
    });
    Route::controller(CompaniesController::class)->group(function () {
        Route::get('/companies', 'index');
        Route::post('/companies', 'store');
        Route::put('/companies/{id}', 'update');
    });
    Route::controller(HolidayController::class)->group(function () {
        Route::get('/holiday', 'index')->middleware('permission:holiday.view');
        Route::get('/holiday/{id}', 'show')->middleware('permission:holiday.view');
        Route::post('/holiday/{id}/transition', 'transition')->middleware('permission:holiday.transition');
        Route::get('/destinations', 'destinations')->middleware('permission:destinations.view');
        Route::post('/destinations', 'storeDestination')->middleware('permission:destinations.create');
        Route::put('/destinations/{id}', 'updateDestination')->middleware('permission:destinations.edit');
        Route::delete('/destinations/{id}', 'destroyDestination')->middleware('permission:destinations.delete');
    });
});

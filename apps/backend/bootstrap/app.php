<?php

use App\Exceptions\ApiError;
use App\Http\Middleware\ApiHeaders;
use App\Http\Middleware\CsrfProtection;
use App\Http\Middleware\LoadSession;
use App\Http\Middleware\Permission;
use App\Http\Middleware\RequireAdmin;
use App\Http\Middleware\RequireAuth;
use App\Http\Middleware\RequireManufacturer;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Exceptions\PostTooLargeException;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\MethodNotAllowedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

$json = fn (int $status, string $code, string $message, mixed $details = null) => response()->json(
    ['error' => array_filter(['code' => $code, 'message' => $message, 'details' => $details], fn ($v) => $v !== null)],
    $status,
);

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Every other domain and plain http:// forward to the main address (WEB_ORIGIN) on the live server.
        $middleware->prepend(\App\Http\Middleware\CanonicalHost::class);
        // The API is cookie-based but not Laravel-session-based: its own session and CSRF checks (as before).
        $middleware->api(prepend: [ApiHeaders::class, LoadSession::class, CsrfProtection::class]);
        $middleware->alias([
            'auth.any' => RequireAuth::class,
            'admin' => RequireAdmin::class,
            'manufacturer' => RequireManufacturer::class,
            'customer' => \App\Http\Middleware\RequireCustomer::class,
            'permission' => Permission::class,
        ]);
        // ft_sid / ft_csrf are read by the API as plain values (and ft_csrf by the browser).
        $middleware->encryptCookies(except: ['ft_sid', 'ft_csrf', 'ft_lang']);
        $middleware->trustProxies(at: '*');
        // The website sets no cookies of its own except ft_lang (no Laravel session or XSRF cookie), as before.
        $middleware->web(remove: [
            \Illuminate\Session\Middleware\StartSession::class,
            \Illuminate\View\Middleware\ShareErrorsFromSession::class,
            \Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class,
        ], append: [\App\Http\Middleware\SiteHeaders::class]);
        // The API receives JSON exactly as sent (as the Node.js version did): no automatic trimming and no
        // "" → null conversion. Each endpoint trims and validates its own fields; rich-text HTML stays as sent.
        $middleware->convertEmptyStringsToNull(except: [fn (Request $r) => $r->is('api/*')]);
        $middleware->trimStrings(except: [fn (Request $r) => $r->is('api/*')]);
    })
    ->withExceptions(function (Exceptions $exceptions) use ($json): void {
        // API errors: {"error": {"code", "message", "details"}}, the format the website and admin expect.
        $exceptions->shouldRenderJsonWhen(fn (Request $r) => $r->is('api', 'api/*'));
        $exceptions->render(function (ApiError $e) use ($json) {
            return $json($e->status, $e->errorCode, $e->getMessage(), $e->details);
        });
        $exceptions->render(function (ValidationException $e, Request $r) use ($json) {
            if (! $r->is('api/*')) {
                return null;
            }
            $details = [];
            foreach ($e->errors() as $path => $messages) {
                foreach ($messages as $m) {
                    $details[] = ['path' => $path, 'message' => $m];
                }
            }

            return $json(400, 'VALIDATION_ERROR', 'The submitted data is invalid', $details);
        });
        $exceptions->render(function (UniqueConstraintViolationException $e, Request $r) use ($json) {
            return $r->is('api/*') ? $json(409, 'CONFLICT', 'A record with these values already exists') : null;
        });
        $exceptions->render(function (PostTooLargeException $e, Request $r) use ($json) {
            return $r->is('api/*') ? $json(413, 'TOO_LARGE', 'Request body too large') : null;
        });
        $exceptions->render(function (ThrottleRequestsException $e, Request $r) use ($json) {
            return $r->is('api/*') ? $json(429, 'RATE_LIMITED', 'Too many requests. Please try again later.')->withHeaders($e->getHeaders()) : null;
        });
        $exceptions->render(function (NotFoundHttpException|MethodNotAllowedHttpException $e, Request $r) use ($json) {
            // API: JSON. Website: the bilingual "page not found" page (no data needed).
            return $r->is('api', 'api/*') ? $json(404, 'NOT_FOUND', 'Endpoint not found') : response()->view('site.global-not-found', [], 404);
        });
        $exceptions->render(function (Throwable $e, Request $r) use ($json) {
            if (! $r->is('api', 'api/*') || $e instanceof Symfony\Component\HttpKernel\Exception\HttpExceptionInterface) {
                return null;
            }
            if ($e instanceof Illuminate\Http\Exceptions\HttpResponseException) {
                return $e->getResponse(); // e.g. the public forms' "too many requests" answer (429)
            }
            report($e);

            return $json(500, 'INTERNAL', 'An unexpected error occurred', config('app.debug') ? $e->getMessage() : null);
        });
    })->create();

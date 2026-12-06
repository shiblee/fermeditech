<?php

namespace App\Services;

use App\Http\Controllers\Api\PublicCatalogueController;
use App\Http\Controllers\Api\PublicController;
use App\Http\Controllers\Api\PublicFormsController;
use Illuminate\Http\Request;

/**
 * Data for the Blade website, taken from the same code as the public API the Next.js website used, so both
 * show exactly the same content. Results are arrays (the decoded JSON), cached for the request.
 */
final class SiteData
{
    private static array $cache = [];

    /** GET /api/public/<path> through its controller; returns [status, data]. */
    public static function call(string $controller, string $method, array $query = [], array $args = []): array
    {
        $key = $controller.$method.json_encode($query).json_encode($args);
        if (! isset(self::$cache[$key])) {
            $request = Request::create('/', 'GET', $query);
            try {
                $res = app($controller)->{$method}($request, ...$args);
                self::$cache[$key] = [$res->getStatusCode(), $res->getData(true)];
            } catch (\App\Exceptions\ApiError $e) {
                self::$cache[$key] = [$e->status, null];
            }
        }

        return self::$cache[$key];
    }

    public static function site(string $locale): ?array
    {
        [$status, $data] = self::call(PublicController::class, 'site', ['locale' => $locale]);

        return $status === 200 ? $data : null;
    }

    public static function page(string $locale, string $slug): array
    {
        [$status, $data] = self::call(PublicController::class, 'page', ['locale' => $locale, 'slug' => $slug]);

        return $status === 200 ? ['page' => $data['page'], 'availableIn' => []] : ['page' => null, 'availableIn' => $data['availableIn'] ?? []];
    }

    public static function partners(string $locale): array
    {
        return self::call(PublicFormsController::class, 'partnerLogos', ['locale' => $locale])[1]['items'] ?? [];
    }

    public static function catalogue(string $method, array $query, array $args = []): array
    {
        return self::call(PublicCatalogueController::class, $method, $query, $args);
    }
}

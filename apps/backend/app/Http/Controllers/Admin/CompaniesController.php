<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\Company;
use App\Models\CustomerProfile;
use App\Models\Media;
use App\Models\Model;
use App\Services\Catalogue;
use App\Services\Manufacturers;
use App\Support\Audit;
use App\Support\Http;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Companies (/api/admin/companies): name and logo; customers are linked to one on their own page. No delete. */
class CompaniesController extends Controller
{
    /** Logo URLs per company id (only where the logo file still exists). */
    public static function logos(iterable $rows): array
    {
        $rows = collect($rows);
        $media = Media::whereIn('id', $rows->pluck('logo_id')->filter())->whereNull('deleted_at')->get()->keyBy('id');
        $out = [];
        foreach ($rows as $r) {
            if ($r->logo_id && ($m = $media->get($r->logo_id))) {
                $out[$r->id] = Catalogue::mediaUrls($m, 'en');
            }
        }

        return $out;
    }

    public function index(): JsonResponse
    {
        $rows = Company::orderBy('name')->get();
        $logos = self::logos($rows);
        $counts = CustomerProfile::whereNotNull('company_id')->selectRaw('company_id, COUNT(*) AS n')->groupBy('company_id')->pluck('n', 'company_id');

        return response()->json(['items' => $rows->map(fn (Company $c) => [
            'id' => $c->id, 'name' => $c->name, 'logoId' => $c->logo_id, 'logo' => isset($logos[$c->id]) ? ['small' => $logos[$c->id]['small']] : null,
            'customers' => (int) ($counts[$c->id] ?? 0), 'createdAt' => Model::iso($c->created_at),
        ])->values()->all()]);
    }

    private static function input(Request $request, ?string $id): array
    {
        $b = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:200'],
            'logoId' => ['sometimes', 'nullable', 'uuid'],
        ], ['name.*' => 'Enter the company name (at least 2 characters)']);
        $name = trim($b['name']);
        if (Company::where('name', $name)->when($id, fn ($q) => $q->whereKeyNot($id))->exists()) {
            throw new ApiError(409, 'NAME_IN_USE', 'There is already a company with this name', [['path' => 'name', 'message' => 'There is already a company with this name']]);
        }
        $logo = $b['logoId'] ?? null;
        if ($logo) {
            Manufacturers::assertLogo($logo);
        }

        return ['name' => $name, 'logo_id' => $logo];
    }

    public function store(Request $request): JsonResponse
    {
        $c = Company::create(self::input($request, null));
        Audit::log($request, 'company.create', 'company', $c->id, ['name' => $c->name]);

        return response()->json(['id' => $c->id], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $c = Company::find($id) ?? throw ApiError::notFound('Company');
        $c->fill(self::input($request, $c->id))->save();
        Audit::log($request, 'company.update', 'company', $c->id, ['name' => $c->name]);

        return response()->json(['ok' => true]);
    }
}

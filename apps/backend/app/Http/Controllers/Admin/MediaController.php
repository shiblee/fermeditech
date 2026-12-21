<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\DocumentVersion;
use App\Models\Manufacturer;
use App\Models\Media;
use App\Models\ProductImage;
use App\Services\MediaFiles;
use App\Services\Storage;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\Http;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

/** Admin: the media library (modules/media/routes.ts). */
class MediaController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $p = Http::pagination($request);
        $type = match ($request->query('type')) { 'image' => 'image/', 'pdf' => 'application/pdf', default => null };
        $where = fn ($q) => $q->whereNull('deleted_at')
            ->when($p['q'], fn ($w) => $w->where('original_name', 'like', "%{$p['q']}%"))
            ->when($type, fn ($w) => $w->where('mime_type', 'like', "{$type}%"));
        $total = $where(Media::query())->count();
        $items = $where(Media::query())->orderByDesc('created_at')->skip(($p['page'] - 1) * $p['pageSize'])->take($p['pageSize'])->get();

        return response()->json(Http::paged($items->map(fn ($m) => MediaFiles::present($m))->all(), $total, $p['page'], $p['pageSize']));
    }

    public function store(Request $request): JsonResponse
    {
        $file = $request->file('file');
        if (! $file || ! $file->isValid()) {
            throw ApiError::badRequest('Choose a file to upload');
        }
        if ($file->getSize() > MediaFiles::MAX_BYTES) {
            throw new ApiError(413, 'TOO_LARGE', 'Request body too large');
        }
        $visibility = $request->input('visibility') === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
        $media = MediaFiles::store(file_get_contents($file->getRealPath()), $file->getClientOriginalName(), $visibility, Actor::id($request));
        Audit::log($request, 'media.upload', 'media', $media->id, ['name' => $media->original_name, 'visibility' => $visibility]);

        return response()->json(MediaFiles::present($media), 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['altText' => ['present', 'array'], 'altText.*' => ['nullable', 'string', 'max:200']]);
        $alt = array_map(fn ($v) => trim((string) $v), $b['altText']);
        $media = Media::find($id) ?? throw ApiError::notFound('File');
        $media->forceFill(['alt_text' => (object) $alt])->save();
        Audit::log($request, 'media.update', 'media', $id, ['altText' => $alt]);

        return response()->json(MediaFiles::present($media));
    }

    /** Where is this file used? Page sections, settings, document versions, product images, manufacturer and company logos. */
    private static function usage(string $storageKey, string $id): int
    {
        $needle = '%'.explode('.', $storageKey)[0].'%';

        return (int) DB::selectOne('SELECT count(*) AS n FROM page_sections WHERE CAST(data AS CHAR) LIKE ?', [$needle])->n
            + (int) DB::selectOne('SELECT count(*) AS n FROM settings WHERE CAST(value AS CHAR) LIKE ?', [$needle])->n
            + DocumentVersion::where('media_id', $id)->count() + ProductImage::where('media_id', $id)->count() + Manufacturer::where('logo_id', $id)->count()
            + \App\Models\Company::where('logo_id', $id)->count();
    }

    public function destroy(Request $request, string $id): Response
    {
        Http::uuid($id);
        $media = Media::whereKey($id)->whereNull('deleted_at')->first() ?? throw ApiError::notFound('File');
        $used = self::usage($media->storage_key, $id);
        if ($used > 0) {
            throw ApiError::conflict("This file is used in {$used} place(s). Remove it there first.");
        }
        $media->forceFill(['deleted_at' => now()])->save();
        Storage::delete($media->visibility, $media->storage_key);
        foreach ((array) ($media->variants ?? []) as $v) {
            $key = preg_replace(['#^/media/#', '#^https?://[^/]+/#'], '', (string) $v);
            if (Storage::validKey($key)) {
                Storage::delete($media->visibility, $key);
            }
        }
        Audit::log($request, 'media.delete', 'media', $id, ['name' => $media->original_name]);

        return response()->noContent();
    }
}

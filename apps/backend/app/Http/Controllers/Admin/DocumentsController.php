<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\Document;
use App\Models\DocumentVersion;
use App\Models\Media;
use App\Models\Model;
use App\Models\ProductDocument;
use App\Services\Catalogue;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\Http;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Product manuals, datasheets, brochures and certificates, with versions (modules/catalogue/documents.routes.ts). */
class DocumentsController extends Controller
{
    private static function input(Request $request, bool $withMedia = false): array
    {
        $b = $request->validate(array_merge([
            'type' => ['required', Rule::in(Catalogue::DOC_TYPES)], 'visibility' => ['required', Rule::in(['PUBLIC', 'PRIVATE'])],
            'locale' => ['sometimes', 'nullable', 'string', 'max:10'], 'title' => ['required', 'array'], 'title.*' => ['nullable', 'string', 'max:200'],
            'status' => ['required', Rule::in(['DRAFT', 'PUBLISHED', 'ARCHIVED'])], 'expiresAt' => ['sometimes', 'nullable', 'date'],
        ], $withMedia ? ['mediaId' => ['required', 'uuid']] : []));
        $title = array_map(fn ($v) => trim((string) $v), $b['title']);
        if (! array_filter($title)) {
            throw ValidationException::withMessages(['title' => 'Enter a title']);
        }

        return ['type' => $b['type'], 'visibility' => $b['visibility'], 'locale' => $b['locale'] ?? null, 'title' => $title, 'status' => $b['status'],
            'expiresAt' => $b['expiresAt'] ?? null] + ($withMedia ? ['mediaId' => $b['mediaId']] : []);
    }

    private static function assertFile(string $mediaId, string $visibility): void
    {
        $m = Media::whereKey($mediaId)->whereNull('deleted_at')->first() ?? throw ApiError::badRequest('Upload the file to the media library first');
        if ($m->mime_type !== 'application/pdf' && ! str_starts_with($m->mime_type, 'image/')) {
            throw ApiError::badRequest('Documents must be PDF or image files');
        }
        if ($m->visibility !== $visibility) {
            throw ApiError::badRequest('The file is '.strtolower($m->visibility).' but the document is '.strtolower($visibility));
        }
    }

    public function index(Request $request): JsonResponse
    {
        $p = Http::pagination($request);
        $request->validate(['type' => ['sometimes', Rule::in(Catalogue::DOC_TYPES)], 'excludeType' => ['sometimes', Rule::in(Catalogue::DOC_TYPES)]]);
        $type = $request->query('type');
        $exclude = $request->query('excludeType');
        $where = function ($q) use ($type, $exclude, $p) {
            if ($type) {
                $q->where('type', $type);
            } elseif ($exclude) {
                $q->where('type', '<>', $exclude);
            }
            if ($p['q']) {
                // Search the Dutch and English title inside the stored JSON.
                $q->where(fn ($w) => $w->whereRaw("JSON_UNQUOTE(JSON_EXTRACT(title, '$.nl')) LIKE ?", ["%{$p['q']}%"])->orWhereRaw("JSON_UNQUOTE(JSON_EXTRACT(title, '$.en')) LIKE ?", ["%{$p['q']}%"]));
            }

            return $q;
        };
        $total = $where(Document::query())->count();
        $rows = $where(Document::query());
        Http::sort($rows, $p['sort'], [
            'title' => "COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(documents.title, '$.nl')), ''), JSON_UNQUOTE(JSON_EXTRACT(documents.title, '$.en')))",
            'titleEn' => "COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(documents.title, '$.en')), ''), JSON_UNQUOTE(JSON_EXTRACT(documents.title, '$.nl')))",
            'type' => 'type', 'locale' => 'locale', 'status' => 'status', 'expires' => 'expires_at',
            'products' => '(SELECT COUNT(*) FROM product_documents pd WHERE pd.document_id = documents.id)',
            'version' => '(SELECT MAX(v.version) FROM document_versions v WHERE v.document_id = documents.id)',
        ]);
        $rows = $rows->orderByDesc('created_at')->skip(($p['page'] - 1) * $p['pageSize'])->take($p['pageSize'])
            ->with(['versions' => fn ($q) => $q->orderByDesc('version'), 'versions.media', 'products.product.translations' => fn ($q) => $q->where('locale', 'nl')])->get();

        return response()->json(Http::paged($rows->map(fn ($d) => [
            'id' => $d->id, 'type' => $d->type, 'visibility' => $d->visibility, 'locale' => $d->locale, 'title' => $d->title, 'status' => $d->status, 'expiresAt' => Model::iso($d->expires_at),
            'file' => Catalogue::currentFile($d),
            'versions' => $d->versions->map(fn ($v) => ['version' => $v->version, 'isCurrent' => $v->is_current, 'createdAt' => Model::iso($v->created_at), 'notes' => $v->notes, 'originalName' => $v->media->original_name])->values()->all(),
            'products' => $d->products->map(fn ($x) => $x->product->translations->first()?->name ?? '')->values()->all(),
        ])->all(), $total, $p['page'], $p['pageSize']));
    }

    public function store(Request $request): JsonResponse
    {
        $b = self::input($request, true);
        self::assertFile($b['mediaId'], $b['visibility']);
        $d = DB::transaction(function () use ($b, $request) {
            $d = Document::create(['type' => $b['type'], 'visibility' => $b['visibility'], 'locale' => $b['locale'], 'title' => $b['title'], 'status' => $b['status'], 'expires_at' => $b['expiresAt'] ? Carbon::parse($b['expiresAt']) : null]);
            DocumentVersion::create(['document_id' => $d->id, 'version' => 1, 'media_id' => $b['mediaId'], 'is_current' => true, 'created_by' => Actor::id($request)]);

            return $d;
        });
        Audit::log($request, 'document.create', 'document', $d->id, $b);

        return response()->json(['id' => $d->id], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = self::input($request);
        $d = Document::with('versions.media')->find($id) ?? throw ApiError::notFound('Document');
        if ($d->versions->contains(fn ($v) => $v->media->visibility !== $b['visibility'])) {
            throw ApiError::conflict('Visibility must match the stored files. Upload a new version with the right visibility instead.');
        }
        $d->forceFill(['type' => $b['type'], 'visibility' => $b['visibility'], 'locale' => $b['locale'], 'title' => $b['title'], 'status' => $b['status'], 'expires_at' => $b['expiresAt'] ? Carbon::parse($b['expiresAt']) : null])->save();
        Audit::log($request, 'document.update', 'document', $id, $b);

        return response()->json(['ok' => true]);
    }

    /** New version: the previous file stays in history; only the newest is served. */
    public function version(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['mediaId' => ['required', 'uuid'], 'notes' => ['sometimes', 'nullable', 'string', 'max:300']]);
        $d = Document::with('versions')->find($id) ?? throw ApiError::notFound('Document');
        self::assertFile($b['mediaId'], $d->visibility);
        $version = max(0, (int) $d->versions->max('version')) + 1;
        DB::transaction(function () use ($id, $version, $b, $request) {
            DocumentVersion::where('document_id', $id)->update(['is_current' => false]);
            DocumentVersion::create(['document_id' => $id, 'version' => $version, 'media_id' => $b['mediaId'], 'is_current' => true, 'notes' => trim((string) ($b['notes'] ?? '')) ?: null, 'created_by' => Actor::id($request)]);
        });
        Audit::log($request, 'document.new_version', 'document', $id, ['version' => $version, 'mediaId' => $b['mediaId']]);

        return response()->json(['version' => $version], 201);
    }

    public function destroy(Request $request, string $id): Response
    {
        Http::uuid($id);
        $n = ProductDocument::where('document_id', $id)->count();
        if ($n) {
            throw ApiError::conflict("This document is attached to {$n} product(s). Detach it first, or archive it.");
        }
        DB::transaction(function () use ($id) {
            DocumentVersion::where('document_id', $id)->delete();
            Document::whereKey($id)->delete();
        });
        Audit::log($request, 'document.delete', 'document', $id);

        return response()->noContent();
    }
}

<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Services\Storage;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;

/** Uploaded files: public ones at /media/<key>, private ones only through signed links (/api/files/<key>). */
class FileController extends Controller
{
    public function private(Request $request, string $key): Response
    {
        $valid = Storage::verifySignedUrl($key, (string) $request->query('exp', ''), (string) $request->query('sig', ''));
        if (! $valid) {
            throw new ApiError(403, 'LINK_EXPIRED', 'This download link is invalid or has expired');
        }
        $data = Storage::get('PRIVATE', $valid);
        if ($data === null) {
            throw new ApiError(404, 'NOT_FOUND', 'File not found');
        }

        return response($data, 200, ['Cache-Control' => 'private, no-store', 'Content-Type' => Storage::contentType($valid), 'X-Content-Type-Options' => 'nosniff']);
    }

    /** Public media with a long cache (random, never-reused keys). */
    public function media(string $key): BinaryFileResponse
    {
        if (! Storage::validKey($key) || ! Storage::exists('PUBLIC', $key)) {
            abort(404);
        }

        return response()->file(Storage::path('PUBLIC', $key), [
            'Content-Type' => Storage::contentType($key),
            'Cache-Control' => 'public, max-age=31536000, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}

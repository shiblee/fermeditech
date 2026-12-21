<?php

namespace App\Services;

use App\Exceptions\ApiError;
use App\Models\CustomerFile;
use App\Models\CustomerLocation;
use App\Models\CustomerOrganization;
use App\Models\CustomerRepairItem;
use App\Models\CustomerRepairJob;
use App\Models\CustomerRepairLoan;
use App\Models\CustomerUser;
use App\Models\User;
use App\Support\Crypto;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Symfony\Component\HttpFoundation\Response;

/**
 * Customer portal (docs/19-customer-portal-plan.md): private files, what a customer account may see, and the
 * shapes the customer and admin APIs return. Customer files never appear in the media library.
 */
final class CustomerPortal
{
    public const MAX_BYTES = 20 * 1024 * 1024;

    private const IMAGE_TYPES = [IMAGETYPE_JPEG => ['jpg', 'image/jpeg'], IMAGETYPE_PNG => ['png', 'image/png'], IMAGETYPE_WEBP => ['webp', 'image/webp']];

    /* ───── files ───── */

    /**
     * Stores an upload (PDF or JPEG/PNG/WebP image) privately for the organisation, or for one personal account
     * ($ownerUserId, with $organizationId null). Images are re-encoded to drop EXIF/GPS data.
     */
    public static function storeFile(UploadedFile $file, ?string $organizationId, ?string $uploadedBy, ?string $ownerUserId = null): CustomerFile
    {
        if (! $file->isValid()) {
            throw ApiError::badRequest('Choose a file to upload');
        }
        if ($file->getSize() > self::MAX_BYTES) {
            throw new ApiError(413, 'TOO_LARGE', 'Files can be at most 20 MB');
        }
        $buf = (string) file_get_contents($file->getRealPath());
        if (str_starts_with($buf, '%PDF-')) {
            [$ext, $mime] = ['pdf', 'application/pdf'];
        } else {
            $info = @getimagesizefromstring($buf);
            [$ext, $mime] = ($info ? self::IMAGE_TYPES[$info[2]] ?? null : null) ?? throw ApiError::badRequest('Only PDF documents and JPEG, PNG or WebP images are allowed');
        }
        $scan = MediaFiles::scan($buf);
        if ($scan['status'] === 'INFECTED') {
            throw new ApiError(422, 'FILE_INFECTED', 'This file contains malware and was not uploaded.');
        }
        if ($ext !== 'pdf' && ($img = @imagecreatefromstring($buf))) {
            imagesavealpha($img, true);
            ob_start();
            match ($ext) { 'jpg' => imagejpeg($img, null, 88), 'png' => imagepng($img, null, 6), 'webp' => imagewebp($img, null, 85) };
            $buf = (string) ob_get_clean();
        }
        $key = 'cust-'.Crypto::randomToken(18).".{$ext}";
        Storage::put('PRIVATE', $key, $buf);

        return CustomerFile::create([
            'organization_id' => $organizationId, 'owner_user_id' => $organizationId ? null : $ownerUserId, 'storage_key' => $key, 'original_name' => mb_substr($file->getClientOriginalName() ?: "file.{$ext}", 0, 200),
            'mime_type' => $mime, 'size_bytes' => strlen($buf), 'uploaded_by' => $uploadedBy,
        ]);
    }

    /** The file itself, for a signed-in user who may see it (checked by the caller). */
    public static function send(CustomerFile $f, bool $download = false): Response
    {
        $data = Storage::get('PRIVATE', $f->storage_key) ?? throw ApiError::notFound('File');
        $name = preg_replace('/[^\w.\- ]+/u', '_', $f->original_name) ?: 'file';

        return response($data, 200, [
            'Content-Type' => $f->mime_type, 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => ($download ? 'attachment' : 'inline').'; filename="'.addcslashes($name, '"\\').'"',
        ]);
    }

    /** A file id belongs to the organisation, or with $organizationId null to the personal account $ownerUserId (or is empty). */
    public static function assertFile(?string $fileId, ?string $organizationId, string $path, ?string $ownerUserId = null): ?string
    {
        $mine = fn ($q) => $organizationId ? $q->where('organization_id', $organizationId) : $q->whereNull('organization_id')->where('owner_user_id', $ownerUserId);
        if ($fileId && ($organizationId === null && $ownerUserId === null || ! $mine(CustomerFile::whereKey($fileId))->exists())) {
            throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown file', [['path' => $path, 'message' => 'Upload the file again']]);
        }

        return $fileId ?: null;
    }

    /* ───── who sees what ───── */

    /**
     * What a CUSTOMER account may see. Linked to an organisation: that link (null when the organisation is blocked).
     * Not linked at all: a personal account (approved access request), returned as an unsaved link without
     * organisation, which sees only the jobs and files the admin added to this person.
     */
    public static function membership(User $user): ?CustomerUser
    {
        if ($user->type !== 'CUSTOMER') {
            return null;
        }
        $m = CustomerUser::with('organization')->find($user->id);
        if (! $m) {
            return (new CustomerUser)->forceFill(['user_id' => $user->id, 'organization_id' => null, 'location_id' => null]);
        }

        return $m->organization?->is_active ? $m : null;
    }

    public static function isPersonal(CustomerUser $m): bool
    {
        return $m->organization_id === null;
    }

    /** Jobs the account may see: its organisation (limited to its branch when it has one), or for a personal account its own jobs. */
    public static function jobsQuery(CustomerUser $m)
    {
        if (self::isPersonal($m)) {
            return CustomerRepairJob::whereNull('organization_id')->where('owner_user_id', $m->user_id);
        }

        return CustomerRepairJob::where('organization_id', $m->organization_id)->when($m->location_id, fn ($q) => $q->where('location_id', $m->location_id));
    }

    /** Branches the account may see (none for a personal account). */
    public static function locationsQuery(CustomerUser $m)
    {
        if (self::isPersonal($m)) {
            return CustomerLocation::whereRaw('1 = 0');
        }

        return CustomerLocation::where('organization_id', $m->organization_id)->when($m->location_id, fn ($q) => $q->whereKey($m->location_id));
    }

    /* ───── shapes ───── */

    private static function date($d): ?string
    {
        return $d ? $d->format('Y-m-d') : null;
    }

    public static function fileRef(?string $id, Collection $files, string $base): ?array
    {
        $f = $id ? $files->get($id) : null;

        return $f ? ['id' => $f->id, 'name' => $f->original_name, 'mimeType' => $f->mime_type, 'url' => "{$base}/{$f->id}"] : null;
    }

    /** Files by id for the given ids (one query). */
    public static function files(iterable $ids): Collection
    {
        $ids = collect($ids)->filter()->unique()->values();

        return $ids->isEmpty() ? collect() : CustomerFile::whereIn('id', $ids)->get()->keyBy('id');
    }

    public static function location(CustomerLocation $l): array
    {
        return [
            'id' => $l->id, 'name' => $l->name, 'address' => $l->address ?? '', 'postcode' => $l->postcode ?? '', 'city' => $l->city ?? '',
            'contactName' => $l->contact_name ?? '', 'phone' => $l->phone ?? '', 'email' => $l->email ?? '', 'facilityManager' => $l->facility_manager ?? '', 'isActive' => $l->is_active,
        ];
    }

    /** A row of the jobs table (jobs loaded with location and items). */
    public static function jobSummary(CustomerRepairJob $j): array
    {
        return [
            'id' => $j->id, 'orderNumber' => $j->order_number ?? '', 'status' => $j->status, 'invoiceStatus' => $j->invoice_status,
            'location' => $j->location ? ['id' => $j->location->id, 'name' => $j->location->name] : null,
            'pickupDate' => self::date($j->pickup_date), 'deliveryDate' => self::date($j->delivery_date),
            'contactName' => $j->contact_name ?? '', 'contactPhone' => $j->contact_phone ?? '',
            'itemCount' => $j->items->count(), 'brands' => $j->items->pluck('brand')->unique()->values()->all(),
            'hasWorkOrder' => (bool) $j->work_order_file_id, 'hasInvoice' => (bool) ($j->invoice_file_id || $j->repair_invoice_file_id),
        ];
    }

    /** The whole job with devices, loans and file links ($fileBase: /api/customer/files or /api/admin/customer-files). */
    public static function jobDetail(CustomerRepairJob $j, string $fileBase): array
    {
        $org = $j->organization;
        $files = self::files(array_merge([$j->work_order_file_id, $j->invoice_file_id, $j->repair_invoice_file_id, $j->loan_invoice_file_id, $org?->loan_terms_file_id], $j->items->pluck('photo_file_id')->all()));

        return array_merge(self::jobSummary($j), [
            'location' => $j->location ? self::location($j->location) : null,
            'notes' => $j->notes ?? '',
            'workOrder' => self::fileRef($j->work_order_file_id, $files, $fileBase),
            'invoice' => self::fileRef($j->invoice_file_id, $files, $fileBase),
            'repairInvoice' => self::fileRef($j->repair_invoice_file_id, $files, $fileBase),
            'loanInvoice' => self::fileRef($j->loan_invoice_file_id, $files, $fileBase),
            'invoicesCreatedAt' => $j->invoices_created_at ? $j->invoices_created_at->toIso8601String() : null,
            'loanTerms' => self::fileRef($org?->loan_terms_file_id, $files, $fileBase),
            'items' => $j->items->map(fn (CustomerRepairItem $i) => [
                'id' => $i->id, 'brand' => $i->brand, 'model' => $i->model ?? '', 'serialNumber' => $i->serial_number ?? '', 'runningHours' => $i->running_hours ?? '',
                'workPerformed' => $i->work_performed ?? '', 'photo' => self::fileRef($i->photo_file_id, $files, $fileBase), 'cost' => $i->cost !== null ? (string) $i->cost : '',
            ])->values()->all(),
            'loans' => $j->loans->map(fn (CustomerRepairLoan $l) => [
                'id' => $l->id, 'brand' => $l->brand, 'model' => $l->model ?? '', 'serialNumber' => $l->serial_number ?? '',
                'deliveredOn' => self::date($l->delivered_on), 'returnedOn' => self::date($l->returned_on), 'notes' => $l->notes ?? '', 'cost' => $l->cost !== null ? (string) $l->cost : '',
            ])->values()->all(),
        ]);
    }

    /** Repaired devices per brand (dashboard tiles). */
    public static function brandCounts($jobsQuery): array
    {
        return CustomerRepairItem::whereIn('job_id', (clone $jobsQuery)->select('id'))
            ->selectRaw('brand, COUNT(*) AS n')->groupBy('brand')->orderByDesc('n')->orderBy('brand')->get()
            ->map(fn ($r) => ['brand' => $r->brand, 'count' => (int) $r->n])->values()->all();
    }

    public static function organization(CustomerOrganization $o, string $fileBase): array
    {
        $files = self::files([$o->logo_file_id, $o->loan_terms_file_id]);

        return [
            'id' => $o->id, 'name' => $o->name, 'email' => $o->email ?? '', 'phone' => $o->phone ?? '', 'isActive' => $o->is_active,
            'logo' => self::fileRef($o->logo_file_id, $files, $fileBase), 'loanTerms' => self::fileRef($o->loan_terms_file_id, $files, $fileBase),
        ];
    }
}

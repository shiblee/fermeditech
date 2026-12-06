<?php

namespace App\Services;

use App\Exceptions\ApiError;
use App\Models\Media;
use App\Models\Session;
use App\Models\User;
use App\Support\Password;

/** Manufacturer logos and sign-in accounts (modules/catalogue/manufacturers.ts). */
final class Manufacturers
{
    /** Logo URLs per manufacturer id (only where the logo file still exists). */
    public static function logos(iterable $rows, string $locale = 'nl'): array
    {
        $rows = collect($rows);
        $media = Media::whereIn('id', $rows->pluck('logo_id')->filter())->whereNull('deleted_at')->get()->keyBy('id');
        $out = [];
        foreach ($rows as $r) {
            if ($r->logo_id && ($m = $media->get($r->logo_id))) {
                $out[$r->id] = Catalogue::mediaUrls($m, $locale);
            }
        }

        return $out;
    }

    public static function assertLogo(string $logoId): void
    {
        if (! Media::whereKey($logoId)->whereNull('deleted_at')->where('visibility', 'PUBLIC')->where('mime_type', 'like', 'image/%')->exists()) {
            throw ApiError::badRequest('Upload an image as logo');
        }
    }

    private static function fieldError(string $path, string $message, int $status = 400, string $code = 'VALIDATION_ERROR'): ApiError
    {
        return new ApiError($status, $code, $message, [['path' => $path, 'message' => $message]]);
    }

    /**
     * Creates, updates or removes the manufacturer's sign-in account (call inside a transaction).
     * No e-mail = no sign-in; when editing, an empty password keeps the current one.
     */
    public static function saveAccount(string $manufacturerId, string $loginEmail, string $password, bool $canSignIn, string $name): void
    {
        $current = User::where('manufacturer_id', $manufacturerId)->first();
        $email = mb_strtolower($loginEmail);
        if ($email === '') {
            if ($password !== '') {
                throw self::fieldError('loginEmail', 'Enter the e-mail address the manufacturer signs in with');
            }
            $current?->delete(); // sign-in removed: account and sessions go

            return;
        }
        $taken = User::where('email', $email)->first(['id']);
        if ($taken && $taken->id !== $current?->id) {
            throw self::fieldError('loginEmail', 'This e-mail address is already in use', 409, 'EMAIL_IN_USE');
        }
        if (! $current && $password === '') {
            throw self::fieldError('password', 'Set a password for the new sign-in account');
        }
        $data = ['email' => $email, 'name' => $name, 'is_active' => $canSignIn];
        if ($password !== '') {
            $data += ['password_hash' => Password::hash($password), 'failed_login_count' => 0, 'locked_until' => null];
        }
        if (! $current) {
            User::create($data + ['type' => 'MANUFACTURER', 'manufacturer_id' => $manufacturerId, 'locale' => 'nl']);

            return;
        }
        $emailChanged = $email !== $current->email;
        $current->forceFill($data)->save();
        // A new password, a new address or a blocked account signs the manufacturer out everywhere.
        if ($password !== '' || $emailChanged || ! $canSignIn) {
            Session::where('user_id', $current->id)->delete();
        }
    }
}

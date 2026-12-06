<?php

namespace App\Services;

use App\Models\Setting;
use App\Models\SettingTranslation;

/** Site settings: business contact details, features and the per-language texts. */
final class Settings
{
    /** Fixed company details (decision D41; packages/shared/src/company.ts). */
    public const COMPANY = [
        'name' => 'Fermeditech',
        'legalName' => 'Fermeditech B.V.',
        'kvkNumber' => '',
        'vatNumber' => '',
        'address' => ['street' => 'Antennestraat 72', 'postalCode' => '1322 AS', 'city' => 'Almere', 'country' => 'NL'],
        'location' => ['lat' => 52.3509185, 'lng' => 5.1851356, 'zoom' => 16],
    ];

    /** Fixed brand colours (DEFAULT_BRAND), with the derived text and tint colours. */
    public const BRANDING = ['primary' => '#1E7395', 'navy' => '#0A2A3F', 'tech' => '#2890BA', 'accent' => '#D6323B', 'techText' => '#1E7395', 'light' => '#EAF4F8'];

    public const PUBLIC_KEYS = ['business.contact', 'features'];

    public const TEXT_KEYS = ['tagline', 'description', 'openingHours', 'footerNote', 'comingSoonTitle', 'comingSoonText', 'emergencyMedicalNotice'];

    public static function map(?array $keys = null): array
    {
        $q = Setting::query();
        if ($keys) {
            $q->whereIn('key', $keys);
        }

        return $q->get()->mapWithKeys(fn ($r) => [$r->key => $r->value])->all();
    }

    public static function get(string $key): mixed
    {
        return Setting::where('key', $key)->first()?->value;
    }

    public static function texts(string $locale, string $fallback): array
    {
        $rows = SettingTranslation::where('setting_key', 'general.texts')->whereIn('locale', [$locale, $fallback])->get();
        $own = $rows->firstWhere('locale', $locale)?->value ?? [];
        $fb = $rows->firstWhere('locale', $fallback)?->value ?? [];

        return array_merge(array_fill_keys(self::TEXT_KEYS, ''), (array) $fb, (array) $own);
    }

    public static function publicSettings(string $locale, string $default): array
    {
        $map = self::map(self::PUBLIC_KEYS);

        return [
            'company' => ['name' => self::COMPANY['name'], 'legalName' => self::COMPANY['legalName'], 'kvkNumber' => self::COMPANY['kvkNumber'], 'vatNumber' => self::COMPANY['vatNumber']],
            'address' => self::COMPANY['address'],
            'location' => self::COMPANY['location'],
            'contact' => $map['business.contact'] ?? null,
            'features' => $map['features'] ?? null,
            'branding' => self::BRANDING,
            'texts' => self::texts($locale, $default),
        ];
    }
}

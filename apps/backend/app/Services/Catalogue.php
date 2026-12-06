<?php

namespace App\Services;

use App\Models\Media;
use App\Models\Product;
use App\Support\Text;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/** Catalogue rules shared by the website and the admin (modules/catalogue/service.ts). */
final class Catalogue
{
    public const AVAILABILITY = ['IN_STOCK', 'LIMITED_STOCK', 'OUT_OF_STOCK', 'ON_REQUEST', 'RENTAL_ONLY', 'COMING_SOON', 'DISCONTINUED'];

    public const DOC_TYPES = ['MANUAL', 'DATASHEET', 'CERTIFICATE', 'BROCHURE', 'OTHER'];

    public const RELATION_TYPES = ['RELATED', 'ACCESSORY', 'SPARE_PART', 'COMPATIBLE', 'VARIANT'];

    public static function productPath(string $locale, string $slug): string
    {
        return "/{$locale}/".($locale === 'nl' ? 'producten' : 'products')."/{$slug}";
    }

    public static function categoryPath(string $locale, string $slug): string
    {
        return "/{$locale}/".($locale === 'nl' ? 'producten' : 'products')."/c/{$slug}";
    }

    /** Products shown publicly in a language: active, in the catalogue, and with a text in that language. */
    public static function live(Builder $q, string $locale): Builder
    {
        return $q->where('products.is_active', true)->where('products.is_catalogue_listed', true)
            ->whereHas('translations', fn ($t) => $t->where('locale', $locale));
    }

    public static function isLive(Product $p): bool
    {
        return $p->is_active && $p->is_catalogue_listed;
    }

    /** Image addresses for the website: original, WebP/AVIF srcsets, small/large, size and alt text. */
    public static function mediaUrls(Media $m, string $locale): array
    {
        $variants = Storage::variantUrls($m->visibility, $m->variants);
        $url = $m->visibility === 'PUBLIC' ? Storage::publicUrl($m->storage_key) : Storage::signedUrl($m->storage_key);
        $set = function (string $prefix) use ($variants) {
            $parts = [];
            foreach ($variants as $k => $u) {
                if ($prefix === '' ? preg_match('/^\d+$/', (string) $k) : str_starts_with((string) $k, $prefix)) {
                    $parts[] = $u.' '.substr((string) $k, strlen($prefix)).'w';
                }
            }

            return implode(', ', $parts);
        };

        return [
            'url' => $url,
            'srcSet' => $set(''),
            'avifSrcSet' => $set('avif-'),
            'small' => $variants['480'] ?? $url,
            'large' => $variants['1600'] ?? $variants['960'] ?? $url,
            'width' => $m->width,
            'height' => $m->height,
            'alt' => ((array) ($m->alt_text ?? []))[$locale] ?? '',
        ];
    }

    /** The current file of a document (versions with media loaded). */
    public static function currentFile(object $doc): ?array
    {
        $versions = collect($doc->versions);
        $v = $versions->firstWhere('is_current', true) ?? $versions->sortByDesc('version')->first();
        if (! $v) {
            return null;
        }

        return [
            'url' => $doc->visibility === 'PUBLIC' ? Storage::publicUrl($v->media->storage_key) : Storage::signedUrl($v->media->storage_key),
            'version' => $v->version,
            'mimeType' => $v->media->mime_type,
            'sizeBytes' => $v->media->size_bytes,
        ];
    }

    /** A localized label from a {"nl": …, "en": …} value, falling back to the first one. */
    public static function label(mixed $labels, string $locale): string
    {
        $labels = (array) ($labels ?? []);

        return ($labels[$locale] ?? '') ?: (string) (array_values($labels)[0] ?? '');
    }

    /** Sort attributes by group, then label. */
    public static function byGroupAndLabel(string $locale): callable
    {
        return fn ($a, $b) => strcmp($a->group, $b->group) ?: Text::compare(self::label($a->labels, $locale), self::label($b->labels, $locale), $locale);
    }

    /** Product cards for lists (relations manufacturer, category.translations, translations, images loaded). */
    public static function cards(Collection $rows, string $locale): array
    {
        $mediaIds = $rows->flatMap(fn ($p) => $p->images->take(1)->pluck('media_id'))->all();
        $media = Media::whereIn('id', $mediaIds)->get()->keyBy('id');

        return $rows->map(function ($p) use ($locale, $media) {
            $t = $p->translations->firstWhere('locale', $locale);
            $first = $p->images->first();
            $img = $first ? $media->get($first->media_id) : null;
            $cat = $p->category?->translations->firstWhere('locale', $locale);

            return [
                'id' => $p->id, 'name' => $t->name, 'slug' => $t->slug, 'path' => self::productPath($locale, $t->slug), 'shortDescription' => $t->short_description,
                'manufacturer' => $p->manufacturer->name, 'modelNumber' => $p->model_number, 'availability' => $p->availability,
                'saleEnabled' => $p->sale_enabled, 'rentalEnabled' => $p->rental_enabled, 'isFeatured' => $p->is_featured,
                'category' => $cat ? ['name' => $cat->name, 'slug' => $cat->slug] : null,
                'image' => $img ? self::mediaUrls($img, $locale) : null,
            ];
        })->values()->all();
    }

    /** Images ordered as on the website: primary first, then by position. */
    public static function imageOrder(): \Closure
    {
        return fn ($q) => $q->orderByDesc('is_primary')->orderBy('sort_order');
    }

    /** Every live product address for the sitemap. */
    public static function sitemapEntries(): array
    {
        $locales = Languages::enabledCodes();
        $out = [];
        foreach (Product::where('is_active', true)->where('is_catalogue_listed', true)->with('translations')->get() as $p) {
            $live = $p->translations->filter(fn ($t) => in_array($t->locale, $locales, true) && ! str_starts_with((string) (((array) $t->seo)['robots'] ?? ''), 'noindex'));
            foreach ($live as $t) {
                $out[] = [
                    'path' => self::productPath($t->locale, $t->slug),
                    'lastModified' => \App\Models\Model::iso($t->updated_at),
                    'alternates' => $live->map(fn ($o) => ['locale' => $o->locale, 'path' => self::productPath($o->locale, $o->slug)])->values()->all(),
                ];
            }
        }

        return $out;
    }
}

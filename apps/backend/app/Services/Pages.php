<?php

namespace App\Services;

use App\Models\Model;
use App\Models\PageTranslation;
use Carbon\CarbonInterface;

/** Page publication rules and public lookups (modules/pages/service.ts). */
final class Pages
{
    public static function isLive(object $t, ?CarbonInterface $now = null): bool
    {
        $now ??= now();

        return $t->status === 'PUBLISHED' || ($t->status === 'SCHEDULED' && $t->publish_at !== null && $t->publish_at->lte($now));
    }

    public static function localePath(string $locale, string $slug): string
    {
        return $slug !== '' ? "/{$locale}/{$slug}" : "/{$locale}";
    }

    /** The page as the website shows it, or null when it is not live in that language. */
    public static function findLive(string $locale, string $slug): ?array
    {
        $now = now();
        $t = PageTranslation::where('locale', $locale)->where('slug', $slug)
            ->with(['page.translations', 'sections' => fn ($q) => $q->where('is_visible', true)
                ->where(fn ($w) => $w->whereNull('publish_at')->orWhere('publish_at', '<=', $now))
                ->where(fn ($w) => $w->whereNull('unpublish_at')->orWhere('unpublish_at', '>', $now))
                ->orderBy('sort_order')])
            ->first();
        if (! $t || $t->page->deleted_at || ! self::isLive($t, $now)) {
            return null;
        }

        return [
            'id' => $t->page->id,
            'systemKey' => $t->page->system_key,
            'template' => $t->page->template,
            'locale' => $t->locale,
            'title' => $t->title,
            'slug' => $t->slug,
            'summary' => $t->summary,
            'seo' => $t->seo,
            'updatedAt' => Model::iso($t->updated_at),
            'reviewedAt' => Model::iso($t->reviewed_at),
            'sections' => $t->sections->map(fn ($s) => ['id' => $s->id, 'type' => $s->type, 'background' => $s->background, 'data' => $s->data])->values()->all(),
            'alternates' => $t->page->translations->filter(fn ($o) => self::isLive($o, $now))
                ->map(fn ($o) => ['locale' => $o->locale, 'path' => self::localePath($o->locale, $o->slug)])->values()->all(),
        ];
    }

    /** For a slug that is not live in a language: the languages where it is live. */
    public static function otherLanguageVersions(string $slug): array
    {
        $now = now();
        $rows = PageTranslation::where('slug', $slug)->whereHas('page', fn ($q) => $q->whereNull('deleted_at'))->with('page.translations')->get();
        $out = [];
        foreach ($rows as $r) {
            foreach ($r->page->translations as $t) {
                if (self::isLive($t, $now)) {
                    $out[] = ['locale' => $t->locale, 'path' => self::localePath($t->locale, $t->slug), 'title' => $t->title];
                }
            }
        }

        return $out;
    }

    public const REVIEWED_TEMPLATES = ['legal', 'medical'];

    public const TEMPLATES = ['default', 'service', 'legal', 'medical', 'landing'];

    private const ISO = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/';

    /**
     * Validates one language version (title, slug, summary, SEO, sections) like translationInput: trims text,
     * fills defaults. Throws a validation error (fields) or returns the normalised body.
     */
    public static function translationInput(array $b): array
    {
        $v = \Illuminate\Support\Facades\Validator::make($b, [
            'title' => ['required', 'string', 'max:160'],
            'slug' => ['present', 'nullable', 'string', 'max:200', 'regex:'.\App\Support\Text::SLUG_PATTERN],
            'summary' => ['sometimes', 'nullable', 'string', 'max:400'],
            'seo' => ['sometimes', 'nullable', 'array'],
            'seo.title' => ['sometimes', 'nullable', 'string', 'max:70'], 'seo.description' => ['sometimes', 'nullable', 'string', 'max:170'],
            'seo.canonical' => ['sometimes', 'nullable', 'string', 'max:300'], 'seo.ogTitle' => ['sometimes', 'nullable', 'string', 'max:90'],
            'seo.ogDescription' => ['sometimes', 'nullable', 'string', 'max:200'], 'seo.ogImage' => ['sometimes', 'nullable', 'string', 'max:500'],
            'sections' => ['present', 'array', 'max:40'],
            'sections.*.type' => ['required', 'string'],
            'sections.*.isVisible' => ['sometimes', 'boolean'],
            'sections.*.publishAt' => ['sometimes', 'nullable', 'string', 'regex:'.self::ISO],
            'sections.*.unpublishAt' => ['sometimes', 'nullable', 'string', 'regex:'.self::ISO],
        ], ['title.required' => 'Title is required', 'slug.regex' => 'Use lower-case letters, numbers, hyphens and / only']);
        if (trim((string) ($b['title'] ?? '')) === '') {
            $v->after(fn ($v) => $v->errors()->add('title', 'Title is required'));
        }
        $v->validate();
        $seo = (array) ($b['seo'] ?? []);
        $robots = $seo['robots'] ?? 'index,follow';
        if (! in_array($robots, ['index,follow', 'noindex,follow', 'noindex,nofollow'], true)) {
            throw \Illuminate\Validation\ValidationException::withMessages(['seo.robots' => 'Invalid option']);
        }
        $t = fn ($x) => trim((string) ($x ?? ''));

        return [
            'title' => $t($b['title']), 'slug' => $t($b['slug']), 'summary' => $t($b['summary'] ?? ''),
            'seo' => ['title' => $t($seo['title'] ?? ''), 'description' => $t($seo['description'] ?? ''), 'canonical' => $t($seo['canonical'] ?? ''),
                'ogTitle' => $t($seo['ogTitle'] ?? ''), 'ogDescription' => $t($seo['ogDescription'] ?? ''), 'ogImage' => $t($seo['ogImage'] ?? ''), 'robots' => $robots],
            'sections' => array_map(fn ($s) => [
                'type' => (string) $s['type'], 'isVisible' => (bool) ($s['isVisible'] ?? true),
                'publishAt' => $s['publishAt'] ?? null, 'unpublishAt' => $s['unpublishAt'] ?? null, 'data' => $s['data'] ?? null,
            ], array_values($b['sections'])),
        ];
    }

    /** Validates each section with its schema and sanitizes rich text. Returns rows ready to insert. */
    public static function prepareSections(array $sections): array
    {
        $rows = [];
        foreach ($sections as $index => $s) {
            $parsed = Blocks::parse($s['type'], $s['data']);
            if (! $parsed['success']) {
                throw \App\Exceptions\ApiError::badRequest('Section '.($index + 1)." ({$s['type']}): {$parsed['error']}");
            }
            $data = $parsed['data'];
            if ($s['type'] === 'richText') {
                $data->html = \App\Support\Sanitize::richText((string) ($data->html ?? ''));
            }
            if ($s['publishAt'] && $s['unpublishAt'] && \Carbon\Carbon::parse($s['unpublishAt'])->lte(\Carbon\Carbon::parse($s['publishAt']))) {
                throw \App\Exceptions\ApiError::badRequest('Section '.($index + 1).': the end date must be after the start date');
            }
            $rows[] = ['type' => $s['type'], 'sort_order' => $index, 'is_visible' => $s['isVisible'],
                'publish_at' => $s['publishAt'] ? \Carbon\Carbon::parse($s['publishAt']) : null, 'unpublish_at' => $s['unpublishAt'] ? \Carbon\Carbon::parse($s['unpublishAt']) : null, 'data' => $data];
        }

        return $rows;
    }

    /** Completeness: a title and at least one section. */
    public static function completeness(string $title, int $sectionCount): array
    {
        $missing = array_keys(array_filter(['title' => $title === '', 'content' => $sectionCount === 0]));

        return ['percent' => (int) round((2 - count($missing)) / 2 * 100), 'missing' => $missing];
    }

    public static function snapshotVersion(string $translationId, ?string $actorId): int
    {
        $t = PageTranslation::with(['sections' => fn ($q) => $q->orderBy('sort_order')])->findOrFail($translationId);
        $version = (int) \App\Models\PageVersion::where('page_translation_id', $translationId)->max('version') + 1;
        \App\Models\PageVersion::create([
            'page_translation_id' => $translationId, 'version' => $version, 'created_by' => $actorId,
            'snapshot' => [
                'title' => $t->title, 'slug' => $t->slug, 'summary' => $t->summary ?? '', 'seo' => $t->seo ?? (object) [],
                'sections' => $t->sections->map(fn ($s) => ['type' => $s->type, 'isVisible' => $s->is_visible, 'publishAt' => Model::iso($s->publish_at), 'unpublishAt' => Model::iso($s->unpublish_at), 'data' => $s->data])->values()->all(),
            ],
        ]);

        return $version;
    }

    /** Writes content to a translation (fields + sections) and records a version (call inside a transaction). */
    public static function applyContent(string $translationId, array $body, ?string $actorId): int
    {
        $sections = self::prepareSections($body['sections']);
        PageTranslation::findOrFail($translationId)->forceFill([
            'title' => $body['title'], 'slug' => $body['slug'], 'summary' => $body['summary'] ?: null, 'seo' => $body['seo'], 'updated_by' => $actorId,
            'draft' => null, 'draft_updated_at' => null, 'draft_updated_by' => null, 'ai_generated_at' => null,
        ])->save();
        \App\Models\PageSection::where('page_translation_id', $translationId)->delete();
        foreach ($sections as $s) {
            \App\Models\PageSection::create($s + ['page_translation_id' => $translationId]);
        }

        return self::snapshotVersion($translationId, $actorId);
    }

    /** Scheduled publication: due SCHEDULED versions become PUBLISHED (run every minute; idempotent). */
    public static function publishScheduled(?CarbonInterface $now = null): int
    {
        return PageTranslation::where('status', 'SCHEDULED')->where('publish_at', '<=', $now ?? now())->update(['status' => 'PUBLISHED']);
    }
}

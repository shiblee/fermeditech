<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\MenuItem;
use App\Models\Model;
use App\Models\Page;
use App\Models\PageSection;
use App\Models\PageTranslation;
use App\Models\PageVersion;
use App\Services\Ai;
use App\Services\AiTranslate;
use App\Services\Languages;
use App\Services\Pages;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\AuthContext;
use App\Support\Http;
use App\Support\Slugs;
use App\Support\Text;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Admin: pages, language versions, drafts, publication and versions (modules/pages/routes.ts). */
class PagesController extends Controller
{
    /** Publication workflow (packages/shared WORKFLOWS.publication). */
    private const TRANSITIONS = [
        'DRAFT' => ['IN_REVIEW', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED'], 'IN_REVIEW' => ['DRAFT', 'SCHEDULED', 'PUBLISHED'],
        'SCHEDULED' => ['DRAFT', 'PUBLISHED'], 'PUBLISHED' => ['DRAFT', 'ARCHIVED'], 'ARCHIVED' => ['DRAFT'],
    ];

    private const TRANSITION_PERMISSION = ['PUBLISHED' => 'publish', 'SCHEDULED' => 'publish', 'ARCHIVED' => 'archive'];

    private static function localeParam(mixed $v): string
    {
        if (! is_string($v) || ! in_array($v, Languages::enabledCodes(true), true)) {
            throw ApiError::badRequest('Unknown language');
        }

        return $v;
    }

    private static function livePage(string $id): Page
    {
        Http::uuid($id);

        return Page::whereKey($id)->whereNull('deleted_at')->first() ?? throw ApiError::notFound('Page');
    }

    public function index(Request $request): JsonResponse
    {
        $p = Http::pagination($request);
        $request->validate(['template' => ['sometimes', Rule::in(Pages::TEMPLATES)]]);
        $status = is_string($request->query('status')) ? $request->query('status') : null;
        $template = is_string($request->query('template')) ? $request->query('template') : null;
        $where = function ($q) use ($p, $status, $template) {
            $q->whereNull('deleted_at')->when($template, fn ($w) => $w->where('template', $template));
            if ($p['q'] || $status) {
                $q->whereHas('translations', function ($t) use ($p, $status) {
                    if ($p['q']) {
                        $t->where(fn ($w) => $w->where('title', 'like', "%{$p['q']}%")->orWhere('slug', 'like', "%{$p['q']}%"));
                    }
                    if ($status) {
                        $t->where('status', $status);
                    }
                });
            }

            return $q;
        };
        $total = $where(Page::query())->count();
        $rows = $where(Page::query());
        $pageCols = [
            'page' => "(SELECT t.title FROM page_translations t WHERE t.page_id = pages.id ORDER BY t.locale = 'nl' DESC, t.locale LIMIT 1)",
            'type' => 'template', 'updated' => 'updated_at',
        ];
        foreach (Languages::enabledCodes() as $l) {
            if (preg_match('/^[a-z]{2,3}$/', $l)) {
                $pageCols["status_{$l}"] = "(SELECT t.status FROM page_translations t WHERE t.page_id = pages.id AND t.locale = '{$l}' LIMIT 1)";
            }
        }
        Http::sort($rows, $p['sort'], $pageCols);
        $rows = $rows->orderBy('sort_order')->orderBy('created_at')->skip(($p['page'] - 1) * $p['pageSize'])->take($p['pageSize'])
            ->with(['translations' => fn ($q) => $q->withCount('sections')])->get();
        $locales = Languages::enabledCodes();
        $items = $rows->map(function ($pg) use ($locales) {
            $tr = [];
            foreach ($locales as $l) {
                $t = $pg->translations->firstWhere('locale', $l);
                $tr[$l] = $t ? ['title' => $t->title, 'slug' => $t->slug, 'status' => $t->status, 'updatedAt' => Model::iso($t->updated_at), 'completeness' => Pages::completeness($t->title, $t->sections_count)['percent']] : null;
            }

            return ['id' => $pg->id, 'systemKey' => $pg->system_key, 'template' => $pg->template, 'updatedAt' => Model::iso($pg->updated_at), 'translations' => (object) $tr];
        })->all();

        return response()->json(array_merge(Http::paged($items, $total, $p['page'], $p['pageSize']), ['locales' => $locales]));
    }

    public function store(Request $request): JsonResponse
    {
        $b = $request->validate([
            'template' => ['required', Rule::in(Pages::TEMPLATES)], 'locale' => ['required', 'string'], 'title' => ['required', 'string', 'max:160'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:200', 'regex:'.Text::SLUG_PATTERN],
        ]);
        $locale = self::localeParam($b['locale']);
        $title = trim($b['title']);
        $slug = trim((string) ($b['slug'] ?? ''));
        if ($slug === '') {
            $slug = Slugs::free($title, fn ($s) => PageTranslation::where('locale', $locale)->where('slug', $s)->exists());
        }
        $actor = Actor::id($request);
        $page = DB::transaction(function () use ($b, $locale, $title, $slug, $actor) {
            $page = Page::create(['template' => $b['template']]);
            $t = PageTranslation::create(['page_id' => $page->id, 'locale' => $locale, 'title' => $title, 'slug' => $slug, 'updated_by' => $actor, 'seo' => (object) []]);
            Pages::snapshotVersion($t->id, $actor);

            return $page;
        });
        Audit::log($request, 'page.create', 'page', $page->id, ['template' => $b['template'], 'locale' => $locale, 'title' => $title, 'slug' => $slug]);

        return response()->json(['id' => $page->id], 201);
    }

    public function show(string $id): JsonResponse
    {
        $page = self::livePage($id);
        $page->load(['translations.sections' => fn ($q) => $q->orderBy('sort_order'), 'translations.versions' => fn ($q) => $q->orderByDesc('version')->limit(30)]);
        $ids = $page->translations->flatMap(fn ($t) => array_merge([$t->updated_by, $t->reviewed_by, $t->draft_updated_by], $t->versions->pluck('created_by')->all()));
        $names = Actor::names($ids);
        $nm = fn ($uid) => $uid ? ($names[$uid] ?? null) : null;
        $translations = [];
        foreach ($page->translations as $t) {
            $d = $t->draft ? json_decode(json_encode($t->draft), true) : null;
            $sectionCount = $d ? count($d['sections'] ?? []) : $t->sections->count();
            $translations[$t->locale] = [
                'id' => $t->id,
                // The editor works on the staged draft when there is one; the live values stay available.
                'title' => $d['title'] ?? $t->title, 'slug' => $d['slug'] ?? $t->slug, 'summary' => $d['summary'] ?? $t->summary ?? '', 'seo' => $d['seo'] ?? $t->seo ?? (object) [],
                'draft' => $d ? ['updatedAt' => Model::iso($t->draft_updated_at), 'updatedBy' => $nm($t->draft_updated_by), 'liveTitle' => $t->title, 'liveSlug' => $t->slug] : null,
                'status' => $t->status, 'publishAt' => Model::iso($t->publish_at), 'isLive' => Pages::isLive($t), 'path' => Pages::localePath($t->locale, $t->slug),
                'reviewedAt' => Model::iso($t->reviewed_at), 'reviewedBy' => $nm($t->reviewed_by), 'updatedAt' => Model::iso($t->updated_at), 'updatedBy' => $nm($t->updated_by),
                'completeness' => Pages::completeness($t->title, $t->sections->count()), 'aiGeneratedAt' => Model::iso($t->ai_generated_at),
                'sections' => $d
                    ? array_map(fn ($s, $i) => ['id' => "draft-{$i}", 'type' => $s['type'], 'isVisible' => $s['isVisible'], 'publishAt' => $s['publishAt'], 'unpublishAt' => $s['unpublishAt'], 'data' => $s['data']], $d['sections'], array_keys($d['sections']))
                    : $t->sections->map(fn ($s) => ['id' => $s->id, 'type' => $s->type, 'isVisible' => $s->is_visible, 'publishAt' => Model::iso($s->publish_at), 'unpublishAt' => Model::iso($s->unpublish_at), 'data' => $s->data])->values()->all(),
                'versions' => $t->versions->map(fn ($v) => ['id' => $v->id, 'version' => $v->version, 'createdAt' => Model::iso($v->created_at), 'createdBy' => $nm($v->created_by)])->values()->all(),
            ];
        }

        return response()->json([
            'id' => $page->id, 'systemKey' => $page->system_key, 'template' => $page->template,
            'requiresReview' => in_array($page->template, Pages::REVIEWED_TEMPLATES, true),
            'locales' => Languages::enabledCodes(), 'aiAvailable' => AiTranslate::available(),
            'translations' => (object) $translations,
        ]);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $b = $request->validate(['template' => ['required', Rule::in(Pages::TEMPLATES)], 'sortOrder' => ['required', 'integer', 'min:0', 'max:10000']]);
        $page = self::livePage($id);
        if ($page->system_key && $b['template'] !== $page->template) {
            throw ApiError::badRequest('The template of a system page cannot be changed');
        }
        $before = ['template' => $page->template, 'sortOrder' => $page->sort_order];
        $page->forceFill(['template' => $b['template'], 'sort_order' => $b['sortOrder']])->save();
        Audit::log($request, 'page.update', 'page', $id, ['before' => $before, 'after' => $b]);

        return response()->json(['ok' => true]);
    }

    /** Saves one language version; a live version is staged as a draft until it is published. */
    public function translation(Request $request, string $id, string $locale): JsonResponse
    {
        Http::uuid($id);
        $locale = self::localeParam($locale);
        $body = Pages::translationInput($request->all());
        $page = Page::whereKey($id)->whereNull('deleted_at')->with('translations')->first() ?? throw ApiError::notFound('Page');
        $existing = $page->translations->firstWhere('locale', $locale);
        if ($page->system_key === 'home' && $body['slug'] !== '') {
            throw ApiError::badRequest('The homepage slug must stay empty');
        }
        if ($page->system_key !== 'home' && $body['slug'] === '') {
            $body['slug'] = $existing?->slug ?: Slugs::free($body['title'], fn ($s) => PageTranslation::where('locale', $locale)->where('slug', $s)->where('page_id', '<>', $id)->exists());
        }
        $clash = PageTranslation::where('locale', $locale)->where('slug', $body['slug'])->first();
        if ($clash && $clash->page_id !== $id) {
            throw ApiError::conflict('The address '.Pages::localePath($locale, $body['slug']).' is already used by another page');
        }
        Pages::prepareSections($body['sections']); // validates before anything is stored
        $actor = Actor::id($request);
        if ($existing && Pages::isLive($existing)) {
            $existing->forceFill(['draft' => $body, 'draft_updated_at' => now(), 'draft_updated_by' => $actor])->save();
            Audit::log($request, 'page_translation.draft', 'page_translation', $existing->id, ['locale' => $locale, 'title' => $body['title'], 'slug' => $body['slug']]);

            return response()->json(['ok' => true, 'staged' => true]);
        }
        [$t, $version] = DB::transaction(function () use ($existing, $body, $id, $locale, $actor) {
            $t = $existing ?? PageTranslation::create(['title' => $body['title'], 'slug' => $body['slug'], 'page_id' => $id, 'locale' => $locale, 'seo' => (object) []]);

            return [$t, Pages::applyContent($t->id, $body, $actor)];
        });
        Audit::log($request, $existing ? 'page_translation.update' : 'page_translation.create', 'page_translation', $t->id, [
            'locale' => $locale, 'version' => $version, 'title' => $body['title'], 'slug' => $body['slug'], 'sections' => count($body['sections']),
        ]);

        return response()->json(['ok' => true, 'version' => $version]);
    }

    public function transition(Request $request, string $id, string $locale): JsonResponse
    {
        Http::uuid($id);
        $locale = self::localeParam($locale);
        $b = $request->validate(['to' => ['required', Rule::in(['DRAFT', 'IN_REVIEW', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED'])], 'publishAt' => ['sometimes', 'string', 'regex:/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/']]);
        $to = $b['to'];
        $t = PageTranslation::where('page_id', $id)->where('locale', $locale)->whereHas('page', fn ($q) => $q->whereNull('deleted_at'))
            ->with(['page', 'versions' => fn ($q) => $q->orderByDesc('version')->limit(1)])->withCount('sections')->first() ?? throw ApiError::notFound('Language version');
        if (! in_array($to, self::TRANSITIONS[$t->status] ?? [], true)) {
            throw ApiError::conflict("A {$t->status} page cannot move to {$to}");
        }
        Actor::require($request, 'pages.'.(self::TRANSITION_PERMISSION[$to] ?? 'transition'));
        if (in_array($to, ['PUBLISHED', 'SCHEDULED'], true)) {
            if ($t->sections_count === 0) {
                throw ApiError::badRequest('Add content before publishing');
            }
            if (in_array($t->page->template, Pages::REVIEWED_TEMPLATES, true)) {
                $lastChange = $t->versions->first()?->created_at ?? $t->updated_at;
                if (! $t->reviewed_at || $t->reviewed_at->lt($lastChange)) {
                    throw new ApiError(409, 'REVIEW_REQUIRED', 'This legal/medical page must be approved by a Medical Content Reviewer after its last change');
                }
            }
        }
        $publishAt = isset($b['publishAt']) ? Carbon::parse($b['publishAt']) : null;
        if ($to === 'SCHEDULED' && (! $publishAt || $publishAt->lte(now()))) {
            throw ApiError::badRequest('Choose a publication date in the future');
        }
        $from = $t->status;
        $actor = Actor::id($request);
        DB::transaction(function () use ($t, $to, $publishAt, $actor) {
            $draft = $t->draft;
            $t->forceFill(['status' => $to, 'publish_at' => $to === 'SCHEDULED' ? $publishAt : ($to === 'PUBLISHED' ? now() : $t->publish_at)])->save();
            // Going offline: a pending draft becomes the working content (nothing is lost).
            if ($draft && in_array($to, ['DRAFT', 'ARCHIVED'], true)) {
                Pages::applyContent($t->id, Pages::translationInput(json_decode(json_encode($draft), true)), $actor);
            }
        });
        Audit::log($request, 'page_translation.transition', 'page_translation', $t->id, ['locale' => $locale, 'from' => $from, 'to' => $to, 'publishAt' => $b['publishAt'] ?? null]);

        return response()->json(['ok' => true, 'status' => $to]);
    }

    /** Publishes the staged draft of a live version (as a new version). */
    public function publishDraft(Request $request, string $id, string $locale): JsonResponse
    {
        Http::uuid($id);
        $locale = self::localeParam($locale);
        $t = PageTranslation::where('page_id', $id)->where('locale', $locale)->whereHas('page', fn ($q) => $q->whereNull('deleted_at'))->with('page')->first();
        if (! $t?->draft) {
            throw ApiError::notFound('Draft');
        }
        if (in_array($t->page->template, Pages::REVIEWED_TEMPLATES, true) && (! $t->reviewed_at || ! $t->draft_updated_at || $t->reviewed_at->lt($t->draft_updated_at))) {
            throw new ApiError(409, 'REVIEW_REQUIRED', 'These changes must be approved by a Medical Content Reviewer before they go live');
        }
        $body = Pages::translationInput(json_decode(json_encode($t->draft), true));
        $clash = PageTranslation::where('locale', $locale)->where('slug', $body['slug'])->first();
        if ($clash && $clash->page_id !== $id) {
            throw ApiError::conflict('The address '.Pages::localePath($locale, $body['slug']).' is already used by another page');
        }
        $version = DB::transaction(fn () => Pages::applyContent($t->id, $body, Actor::id($request)));
        Audit::log($request, 'page_translation.draft_publish', 'page_translation', $t->id, ['locale' => $locale, 'version' => $version]);

        return response()->json(['ok' => true, 'version' => $version]);
    }

    public function discardDraft(Request $request, string $id, string $locale): Response
    {
        Http::uuid($id);
        $locale = self::localeParam($locale);
        $n = PageTranslation::where('page_id', $id)->where('locale', $locale)->whereNotNull('draft')->update(['draft' => null, 'draft_updated_at' => null, 'draft_updated_by' => null]);
        if (! $n) {
            throw ApiError::notFound('Draft');
        }
        Audit::log($request, 'page_translation.draft_discard', 'page_translation', $id, ['locale' => $locale]);

        return response()->noContent();
    }

    public function approve(Request $request, string $id, string $locale): JsonResponse
    {
        Http::uuid($id);
        $locale = self::localeParam($locale);
        $t = PageTranslation::where('page_id', $id)->where('locale', $locale)->first() ?? throw ApiError::notFound('Language version');
        $t->forceFill(['reviewed_by' => Actor::id($request), 'reviewed_at' => now()])->save();
        Audit::log($request, 'page_translation.approve', 'page_translation', $t->id, ['locale' => $locale]);

        return response()->json(['ok' => true]);
    }

    private static function findVersion(string $id, string $locale, string $version): PageVersion
    {
        return PageVersion::where('version', (int) $version)->whereHas('pageTranslation', fn ($q) => $q->where('page_id', $id)->where('locale', $locale))->with('pageTranslation')->first() ?? throw ApiError::notFound('Version');
    }

    public function version(string $id, string $locale, string $version): JsonResponse
    {
        Http::uuid($id);
        $locale = self::localeParam($locale);

        return response()->json(self::findVersion($id, $locale, $version)->toApi(['pageTranslation']));
    }

    public function restore(Request $request, string $id, string $locale, string $version): JsonResponse
    {
        Http::uuid($id);
        $locale = self::localeParam($locale);
        $v = self::findVersion($id, $locale, $version);
        if (Pages::isLive($v->pageTranslation) && ! AuthContext::of($request)->can('pages.publish')) {
            throw ApiError::forbidden('This language version is live; only publishers may restore it');
        }
        $raw = json_decode(json_encode($v->snapshot), true);
        $snap = Pages::translationInput(array_merge($raw, ['summary' => $raw['summary'] ?? '', 'seo' => $raw['seo'] ?? []]));
        $clash = PageTranslation::where('locale', $locale)->where('slug', $snap['slug'])->first();
        if ($clash && $clash->page_id !== $id) {
            throw ApiError::conflict('The slug of that version is now used by another page');
        }
        $sections = Pages::prepareSections($snap['sections']);
        $actor = Actor::id($request);
        $new = DB::transaction(function () use ($v, $snap, $sections, $actor) {
            $v->pageTranslation->forceFill(['title' => $snap['title'], 'slug' => $snap['slug'], 'summary' => $snap['summary'] ?: null, 'seo' => $snap['seo'], 'updated_by' => $actor])->save();
            PageSection::where('page_translation_id', $v->page_translation_id)->delete();
            foreach ($sections as $s) {
                PageSection::create($s + ['page_translation_id' => $v->page_translation_id]);
            }

            return Pages::snapshotVersion($v->page_translation_id, $actor);
        });
        Audit::log($request, 'page_translation.restore', 'page_translation', $v->page_translation_id, ['locale' => $locale, 'restoredVersion' => $v->version, 'newVersion' => $new]);

        return response()->json(['ok' => true, 'version' => $new]);
    }

    public function destroy(Request $request, string $id): Response
    {
        $page = self::livePage($id);
        if ($page->system_key) {
            throw ApiError::badRequest('System pages cannot be deleted; unpublish them instead');
        }
        $linked = MenuItem::where('page_id', $id)->count();
        if ($linked) {
            throw ApiError::conflict("This page is used in {$linked} menu item(s). Remove it from the menus first.");
        }
        // Soft delete; the slugs are freed so the addresses can be reused.
        DB::transaction(function () use ($page, $id) {
            $page->forceFill(['deleted_at' => now()])->save();
            foreach (PageTranslation::where('page_id', $id)->get() as $t) {
                $t->forceFill(['status' => 'ARCHIVED', 'slug' => "{$t->slug}--deleted-".substr($id, -8)])->save();
            }
        });
        Audit::log($request, 'page.delete', 'page', $id);

        return response()->noContent();
    }

    /** AI translation draft (optional, off by default). */
    public function aiTranslate(Request $request, string $id, string $locale): JsonResponse
    {
        AiTranslate::assertAvailable();
        Http::uuid($id);
        $locale = self::localeParam($locale);
        $b = $request->validate(['from' => ['required', 'string', 'min:2', 'max:10'], 'overwrite' => ['sometimes', 'boolean']]);
        if ($b['from'] === $locale) {
            throw ApiError::badRequest('Choose another source language');
        }
        $page = Page::whereKey($id)->whereNull('deleted_at')->with(['translations.sections' => fn ($q) => $q->orderBy('sort_order')])->first() ?? throw ApiError::notFound('Page');
        $src = $page->translations->firstWhere('locale', $b['from']) ?? throw ApiError::badRequest('The source language version does not exist');
        $target = $page->translations->firstWhere('locale', $locale);
        if ($target && ! ($b['overwrite'] ?? false)) {
            throw ApiError::conflict('This language version already exists. Confirm to replace its content with a new AI draft.');
        }
        // Source = what the editor currently sees (the staged draft if there is one).
        $source = $src->draft ? json_decode(json_encode($src->draft), true) : [
            'title' => $src->title, 'slug' => $src->slug, 'summary' => $src->summary ?? '', 'seo' => json_decode(json_encode($src->seo ?? []), true),
            'sections' => $src->sections->map(fn ($x) => ['type' => $x->type, 'isVisible' => $x->is_visible, 'publishAt' => Model::iso($x->publish_at), 'unpublishAt' => Model::iso($x->unpublish_at), 'data' => json_decode(json_encode($x->data), true)])->values()->all(),
        ];
        $translated = AiTranslate::translate(
            ['title' => $source['title'], 'summary' => $source['summary'], 'seo' => $source['seo'], 'sections' => array_map(fn ($x) => ['type' => $x['type'], 'data' => $x['data']], $source['sections'])],
            $b['from'], $locale, "Web page \"{$source['title']}\" (template: {$page->template}).",
        );
        $liveTarget = $target && Pages::isLive($target);
        $slug = $page->system_key === 'home' ? '' : Text::slugify($translated['title']);
        for ($n = 2; $slug !== '' && PageTranslation::where('locale', $locale)->where('slug', $slug)->where('page_id', '<>', $id)->exists(); $n++) {
            $slug = Text::slugify($translated['title'])."-{$n}";
        }
        $body = Pages::translationInput([
            'title' => $translated['title'], 'slug' => $liveTarget ? $target->slug : $slug, 'summary' => $translated['summary'], 'seo' => $translated['seo'],
            'sections' => array_map(fn ($x, $i) => array_merge($x, ['data' => $translated['sections'][$i]['data']]), $source['sections'], array_keys($source['sections'])),
        ]);
        $actor = Actor::id($request);
        if ($liveTarget) {
            $target->forceFill(['draft' => $body, 'draft_updated_at' => now(), 'draft_updated_by' => $actor, 'ai_generated_at' => now()])->save();
        } else {
            DB::transaction(function () use ($target, $id, $locale, $body, $actor) {
                $t = $target ?? PageTranslation::create(['page_id' => $id, 'locale' => $locale, 'title' => $body['title'], 'slug' => $body['slug'], 'seo' => (object) []]);
                Pages::applyContent($t->id, $body, $actor);
                $t->refresh()->forceFill(['ai_generated_at' => now(), 'translation_status' => 'DRAFT'])->save();
            });
        }
        Audit::log($request, 'page_translation.ai_draft', 'page', $id, ['from' => $b['from'], 'to' => $locale, 'model' => Ai::model()]);

        return response()->json(['ok' => true, 'staged' => $liveTarget]);
    }
}

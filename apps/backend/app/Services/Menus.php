<?php

namespace App\Services;

use App\Models\Category;
use App\Models\Menu;
use App\Models\PageTranslation;
use App\Models\Product;
use App\Models\ProductDocument;
use App\Support\Text;

/** Website menus for one language (modules/menus/service.ts). Links to content that is not live are hidden. */
final class Menus
{
    public const KEYS = ['header', 'utility', 'footer_services', 'footer_resources', 'footer_company', 'footer_legal'];

    public static function public(string $locale): array
    {
        $now = now();
        $menus = Menu::with(['items' => fn ($q) => $q->orderBy('sort_order'), 'items.translations' => fn ($q) => $q->where('locale', $locale)])->get();
        $pageIds = $menus->flatMap(fn ($m) => $m->items->pluck('page_id')->filter())->unique()->values()->all();
        $pagePath = [];
        foreach (PageTranslation::whereIn('page_id', $pageIds)->where('locale', $locale)->whereHas('page', fn ($q) => $q->whereNull('deleted_at'))->get() as $t) {
            if (Pages::isLive($t, $now)) {
                $pagePath[$t->page_id] = Pages::localePath($locale, $t->slug);
            }
        }
        // Catalogue routes and category links only when there is live content behind them.
        $liveProducts = Catalogue::live(Product::query(), $locale)->count();
        $liveManuals = ProductDocument::whereHas('document', fn ($d) => $d->where('type', 'MANUAL')->where('status', 'PUBLISHED')->where('visibility', 'PUBLIC'))
            ->whereHas('product', fn ($p) => Catalogue::live($p, $locale))->count();
        $categoryHref = [];
        foreach (Category::where('is_active', true)->with(['translations' => fn ($q) => $q->where('locale', $locale)])
            ->withCount(['products' => fn ($p) => Catalogue::live($p, $locale)])->get() as $c) {
            $t = $c->translations->first();
            if ($t && $c->products_count > 0) {
                $categoryHref[$c->id] = Catalogue::categoryPath($locale, $t->slug);
            }
        }
        $routeHasContent = ['products' => $liveProducts > 0, 'manuals' => $liveManuals > 0];

        $out = [];
        foreach ($menus as $menu) {
            $resolve = function (?string $parentId) use (&$resolve, $menu, $locale, $pagePath, $categoryHref, $routeHasContent) {
                $items = [];
                foreach ($menu->items as $i) {
                    if ($i->parent_id !== $parentId || ! $i->is_visible) {
                        continue;
                    }
                    $tr = $i->translations->first();
                    if (! $tr || ! $tr->is_visible || ! $tr->label) {
                        continue;
                    }
                    $href = null;
                    if ($i->link_type === 'PAGE') {
                        $href = $i->page_id ? ($pagePath[$i->page_id] ?? null) : null;
                    } elseif ($i->link_type === 'ROUTE' && $i->route_key && isset(Text::ROUTE_SEGMENTS[$i->route_key]) && ($routeHasContent[$i->route_key] ?? true) !== false) {
                        $href = "/{$locale}/".(Text::ROUTE_SEGMENTS[$i->route_key][$locale] ?? $i->route_key);
                    } elseif ($i->link_type === 'CATEGORY') {
                        $href = $i->category_id ? ($categoryHref[$i->category_id] ?? null) : null;
                    } elseif ($i->link_type === 'EXTERNAL') {
                        $href = $tr->url ?: null;
                    }
                    $children = $resolve($i->id);
                    // A group heading (no link) is kept only when it has visible children.
                    if (! $href && $i->link_type !== 'NONE') {
                        continue;
                    }
                    if (! $href && ! $children) {
                        continue;
                    }
                    $items[] = ['id' => $i->id, 'label' => $tr->label, 'href' => $href, 'external' => $i->link_type === 'EXTERNAL', 'children' => $children];
                }

                return $items;
            };
            $out[$menu->key] = $resolve(null);
        }

        return $out;
    }
}

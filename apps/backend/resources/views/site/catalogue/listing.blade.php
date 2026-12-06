{{-- components/catalogue/CatalogueListing.tsx --}}
@extends('site.frame')
@php
    $selectedManu = array_values(array_unique(array_merge(...array_map(fn ($v) => array_filter(explode(',', $v), 'strlen'), $q['manufacturer'] ?? []))));
    $selectedAvail = array_values(array_unique(array_merge(...array_map(fn ($v) => array_filter(explode(',', $v), 'strlen'), $q['availability'] ?? []))));
    $one = fn ($k) => $q[$k][0] ?? null;
    // The current query with some keys replaced or removed.
    $qsFor = function (array $patch) use ($q) {
        $pairs = [];
        foreach ($q as $k => $vals) {
            if (array_key_exists($k, $patch)) {
                continue;
            }
            foreach ($vals as $v) {
                $pairs[] = rawurlencode($k).'='.rawurlencode($v);
            }
        }
        foreach ($patch as $k => $v) {
            if ($v !== null && $v !== '') {
                $pairs[] = rawurlencode($k).'='.rawurlencode($v);
            }
        }

        return $pairs ? '?'.str_replace('%20', '+', implode('&', $pairs)) : '';
    };
    $fmt = fn ($s, $vars) => preg_replace_callback('/\{(\w+)\}/', fn ($m) => (string) ($vars[$m[1]] ?? ''), $s);
@endphp
@section('content')
<div class="page-hero"><div class="container-wide"><nav class="breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="{{ $site['systemPaths']['home'] ?? '/'.$site['locale'] }}">{{ $t('common.home') }}</a></li>@if ($cat)<li><a href="{{ $listBase }}">{{ $t('catalogue.title') }}</a></li>@endif<li aria-current="page">{{ $cat['name'] ?? $t('catalogue.title') }}</li></ol></nav><h1>{{ $cat['name'] ?? $t('catalogue.title') }}</h1></div></div>
<div class="container-wide catalogue">
<form method="get" action="{{ $action }}" class="catalogue-search" role="search"><label for="q" class="visually-hidden">{{ $t('catalogue.search') }}</label><input id="q" name="q" type="search" value="{{ $params['q'] ?? '' }}" placeholder="{{ $t('catalogue.search') }}">
@foreach ($selectedManu as $m)<input type="hidden" name="manufacturer" value="{{ $m }}">@endforeach
@foreach ($selectedAvail as $a)<input type="hidden" name="availability" value="{{ $a }}">@endforeach
@if ($params['available'] ?? null)<input type="hidden" name="available" value="{{ $params['available'] }}">@endif
<button class="btn btn-primary">{!! icon('search') !!}{{ $t('catalogue.searchButton') }}</button></form>
<div class="catalogue-layout"><aside class="filters" id="catalogue-filters" aria-labelledby="filters-heading"><h2 id="filters-heading" class="filters-title">{{ $t('catalogue.filters') }}</h2>
<nav aria-label="{{ $t('catalogue.category') }}" class="filter-group"><h3>{{ $t('catalogue.category') }}</h3><ul class="filter-links">
<li><a href="{{ $listBase.$qsFor(['page' => null]) }}"@if (! $cat) aria-current="page"@endif>{{ $t('catalogue.allCategories') }}</a></li>
@foreach ($categories as $c)@if ($c['productCount'] > 0)<li><a href="{{ $c['path'].$qsFor(['page' => null]) }}"@if ($cat && $c['slug'] === $cat['slug']) aria-current="page"@endif>{{ $c['name'] }} <span class="count">({{ $c['productCount'] }})</span></a></li>@endif @endforeach
</ul></nav>
<form method="get" action="{{ $action }}" data-auto-filter>
@if ($params['q'] ?? null)<input type="hidden" name="q" value="{{ $params['q'] }}">@endif
@if ($view === 'list')<input type="hidden" name="view" value="list">@endif
<fieldset class="filter-group"><legend>{{ $t('catalogue.purpose') }}</legend>
@foreach ([['', $t('catalogue.purposeAll')], ['purchase', $t('catalogue.purposePurchase')], ['rental', $t('catalogue.purposeRental')]] as [$v, $l])<label class="filter-check"><input type="radio" name="available" value="{{ $v }}"@if (($params['available'] ?? '') === $v) checked @endif>{{ $l }}</label>@endforeach
</fieldset>
@if (count($listing['facets']['manufacturers']))<fieldset class="filter-group"><legend>{{ $t('catalogue.manufacturer') }}</legend>@foreach ($listing['facets']['manufacturers'] as $m)<label class="filter-check"><input type="checkbox" name="manufacturer" value="{{ $m['slug'] }}"@if (in_array($m['slug'], $selectedManu, true)) checked @endif>{{ $m['name'] }} <span class="count">({{ $m['count'] }})</span></label>@endforeach</fieldset>@endif
@if (count($listing['facets']['availability']))<fieldset class="filter-group"><legend>{{ $t('catalogue.availability') }}</legend>@foreach ($listing['facets']['availability'] as $a)<label class="filter-check"><input type="checkbox" name="availability" value="{{ $a['value'] }}"@if (in_array($a['value'], $selectedAvail, true)) checked @endif>{{ $t('availability.'.$a['value']) }} <span class="count">({{ $a['count'] }})</span></label>@endforeach</fieldset>@endif
@foreach ($listing['facets']['specs'] as $f)<fieldset class="filter-group"><legend>{{ $f['label'] }}</legend>
@if ($f['dataType'] === 'BOOLEAN')<label class="filter-check"><input type="checkbox" name="spec_{{ $f['key'] }}" value="true"@if ($one('spec_'.$f['key']) === 'true') checked @endif>{{ $f['label'] }} <span class="count">({{ $f['count'] }})</span></label>
@else<label class="filter-check" style="flex-wrap:wrap"><span>{{ $t('catalogue.max') }}</span><input type="number" name="spec_{{ $f['key'] }}_max" step="any" min="{{ $f['min'] }}" max="{{ $f['max'] }}" value="{{ $one('spec_'.$f['key'].'_max') ?? '' }}" style="width:110px;min-height:40px;padding:0 8px;border:1px solid var(--color-border-strong);border-radius:8px" aria-label="{{ $f['label'] }} {{ $t('catalogue.max') }}{{ $f['unit'] ? ' ('.$f['unit'].')' : '' }}">@if ($f['unit'])<span class="count">{{ $f['unit'] }}</span>@endif</label>@endif
</fieldset>@endforeach
<noscript><button class="btn btn-primary btn-sm">{{ $t('catalogue.applyFilters') }}</button></noscript>
@if ($hasFilters)<div class="filter-actions"><a class="btn btn-secondary btn-sm" href="{{ $action }}">{{ $t('catalogue.clearFilters') }}</a></div>@endif
</form></aside>
<section aria-labelledby="results-heading" class="results"><div class="results-bar">
<button type="button" class="btn btn-secondary btn-sm filter-toggle" aria-expanded="false" aria-controls="catalogue-filters" data-label-open="{{ $t('catalogue.filters') }}" data-label-close="{{ $t('common.close') }}">{!! icon('menu') !!}{{ $t('catalogue.filters') }}</button>
<h2 id="results-heading" class="results-count" aria-live="polite">{{ $fmt($t('catalogue.results'), ['n' => $listing['total']]) }}</h2>
<form method="get" action="{{ $action }}" class="results-sort" data-auto-filter>
@foreach ($q as $k => $vals)@if ($k !== 'sort' && $k !== 'page')@foreach ($vals as $v)<input type="hidden" name="{{ $k }}" value="{{ $v }}">@endforeach @endif @endforeach
<label for="sort">{{ $t('catalogue.sort') }}</label><select id="sort" name="sort">@foreach (['featured' => 'catalogue.sortFeatured', 'name' => 'catalogue.sortName', 'manufacturer' => 'catalogue.sortManufacturer'] as $v => $k)<option value="{{ $v }}"@if (($params['sort'] ?? 'featured') === $v) selected @endif>{{ $t($k) }}</option>@endforeach</select>
<noscript><button class="btn btn-secondary btn-sm">{{ $t('catalogue.applyFilters') }}</button></noscript></form>
<div class="view-toggle" role="group" aria-label="{{ $t('catalogue.viewGrid') }} / {{ $t('catalogue.viewList') }}"><a href="{{ $action.$qsFor(['view' => null]) }}"@if ($view === 'grid') aria-current="true"@endif>{{ $t('catalogue.viewGrid') }}</a><a href="{{ $action.$qsFor(['view' => 'list']) }}"@if ($view === 'list') aria-current="true"@endif>{{ $t('catalogue.viewList') }}</a></div>
</div>
@if (! count($listing['items']))
<div class="empty-state">{!! icon('search') !!}<h3>{{ $t('catalogue.noResults') }}</h3><p>{{ $t('catalogue.noResultsText') }}</p><div class="btn-row-center">@if ($hasFilters)<a class="btn btn-secondary" href="{{ $action }}">{{ $t('catalogue.clearFilters') }}</a>@endif @if ($site['systemPaths']['contact'] ?? null)<a class="btn btn-primary" href="{{ $site['systemPaths']['contact'] }}">{{ $t('footer.contact') }}</a>@endif</div></div>
@else
<ul class="product-grid product-grid-{{ $view }}">@foreach ($listing['items'] as $p)<li>@include('site.catalogue.card', ['p' => $p, 'view' => $view, 'infoHref' => $infoHref, 'compareLabels' => ['add' => $t('catalogue.compareAdd'), 'max' => $t('catalogue.compareMax')]])</li>@endforeach</ul>
@endif
</section></div></div>
<div class="compare-bar" role="region" aria-label="{{ $t('catalogue.compare') }}" hidden data-compare-bar data-compare-base="{{ $listBase }}/{{ $site['locale'] === 'nl' ? 'vergelijken' : 'compare' }}" data-label-selected="{{ $t('catalogue.compareSelected') }}"><span aria-live="polite"></span><a class="btn btn-white btn-sm is-disabled" aria-disabled="true">{{ $t('catalogue.compare') }}</a><button type="button" class="btn btn-ghost-light btn-sm" data-compare-clear>{{ $t('catalogue.compareClear') }}</button></div>
@endsection

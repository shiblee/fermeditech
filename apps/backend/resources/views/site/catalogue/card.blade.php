{{-- components/catalogue/ProductCard.tsx --}}
@php($view = $view ?? 'grid')
<article class="product-card product-card-{{ $view }}"><a href="{{ $p['path'] }}" class="product-media" tabindex="-1" aria-hidden="true">
@if ($p['image'])
@include('site.picture', ['img' => $p['image'], 'src' => $p['image']['small'], 'sizes' => $view === 'list' ? '200px' : '(max-width: 700px) 90vw, 360px', 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async', 'width' => $p['image']['width'] ?? 640, 'height' => $p['image']['height'] ?? 480])
@else
<span class="product-media-empty">{!! icon('pulse') !!}</span>
@endif
@if ($p['isFeatured'])<span class="ribbon">{{ $t('catalogue.featured') }}</span>@endif
</a><div class="product-body"><p class="product-maker">{{ $p['manufacturer'] }}{{ $p['modelNumber'] ? ' · '.$p['modelNumber'] : '' }}</p><h3><a href="{{ $p['path'] }}">{{ $p['name'] }}</a></h3>
@if ($p['shortDescription'])<p class="product-desc">{{ $p['shortDescription'] }}</p>@endif
<div class="product-meta">@include('site.catalogue.availability', ['value' => $p['availability']])@if ($p['saleEnabled'])<span class="chip">{{ $t('product.forPurchase') }}</span>@endif @if ($p['rentalEnabled'])<span class="chip">{{ $t('product.forRental') }}</span>@endif</div>
<div class="product-actions"><a class="btn btn-primary btn-sm" href="{{ $p['path'] }}">{{ $t('catalogue.viewProduct') }}<span class="visually-hidden">: {{ $p['name'] }}</span></a>
@if (! empty($infoHref))<a class="btn btn-secondary btn-sm" href="{{ str_replace(['{name}', '{id}'], [rawurlencode($p['name']), $p['id']], $infoHref) }}">{{ $t('catalogue.requestInfo') }}<span class="visually-hidden">: {{ $p['name'] }}</span></a>@endif
@if (! empty($compareLabels))<label class="compare-toggle" data-compare-id="{{ $p['id'] }}" data-compare-max="{{ $compareLabels['max'] }}"><input type="checkbox">{{ $compareLabels['add'] }}<span class="visually-hidden">: {{ $p['name'] }}</span></label>@endif
</div></div></article>

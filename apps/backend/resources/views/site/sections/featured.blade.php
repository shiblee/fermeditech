@php([, $res] = \App\Services\SiteData::catalogue('featured', array_filter(['locale' => $site['locale'], 'limit' => $data['limit'] ?? 6, 'ids' => implode(',', $data['productIds'] ?? [])])))
@php($items = $res['items'] ?? [])
@if (count($items))
<section class="section"><div class="container"><div class="section-head-row"><div class="section-head">@if ($data['title'])<h2>{{ $data['title'] }}</h2>@endif @if ($data['intro'])<p>{{ $data['intro'] }}</p>@endif</div>
@if ($data['showAllLink'])<a class="btn btn-secondary" href="/{{ $site['locale'] }}/{{ $site['locale'] === 'nl' ? 'producten' : 'products' }}">{{ $t('catalogue.allProducts') }}</a>@endif
</div><ul class="product-grid product-grid-featured">@foreach ($items as $p)<li>@include('site.catalogue.card', ['p' => $p])</li>@endforeach</ul></div></section>
@endif

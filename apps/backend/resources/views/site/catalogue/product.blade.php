{{-- components/catalogue/ProductPage.tsx --}}
@extends('site.frame')
@php
    $locale = $site['locale'];
    $base = '/'.$locale.'/'.($locale === 'nl' ? 'producten' : 'products');
    $contact = $site['settings']['contact'];
    $contactPath = $site['systemPaths']['contact'] ?? null;
    $email = $contact['customerServiceEmail'] ?? '';
    $mail = fn ($key) => $email ? str_replace('{name}', rawurlencode($p['name']), "mailto:{$email}?subject=".str_replace(rawurlencode('{name}'), '{name}', rawurlencode($t($key)))) : null;
    // Request buttons open the site's own forms; e-mail links remain only as a fallback.
    $formLink = fn ($type, $key) => $contactPath ? "{$contactPath}?type={$type}&product={$p['id']}&subject=".rawurlencode(str_replace('{name}', $p['name'], $t($key))).'#contactformulier' : $mail($key);
    $serviceLink = ($site['systemPaths']['service'] ?? null) ? $site['systemPaths']['service'].'#service-aanvragen' : $formLink('MAINTENANCE', 'product.maintenanceSubject');
    $langName = fn ($code) => $code ? $t('language.'.$code) : null;
    $specGroups = array_values(array_unique(array_column($p['specs'], 'group')));
    $nf = new \NumberFormatter($locale === 'nl' ? 'nl_NL' : 'en', \NumberFormatter::DECIMAL);
    $nf->setAttribute(\NumberFormatter::MAX_FRACTION_DIGITS, 3);
    $fmtSpec = fn ($v) => is_int($v) || is_float($v) ? $nf->format($v) : ($locale === 'nl' ? preg_replace('/(\d)\.(\d)/', '$1,$2', (string) $v) : (string) $v);
    $fmtValue = fn ($v, $unit) => is_bool($v) ? ($v ? '✓' : '—') : $fmtSpec($v).($unit && $unit !== '%' ? " {$unit}" : ($unit ?? ''));
    $size = fn ($b) => $b > 1048576 ? number_format($b / 1048576, 1, '.', '').' MB' : max(1, (int) round($b / 1024)).' KB';
    $hasMain = count($p['keyFeatures']) || $p['fullDescription'] || count($p['specs']) || $p['intendedUse'] || $p['safetyInfo'] || $p['warrantyInfo'];
    $jsonLd = ['@context' => 'https://schema.org', '@graph' => [
        array_filter(['@type' => 'Product', 'name' => $p['name'], 'brand' => ['@type' => 'Brand', 'name' => $p['manufacturer']['name']], 'model' => $p['modelNumber'] ?: null, 'sku' => $p['sku'] ?: null,
            'description' => $p['shortDescription'] ?: null, 'image' => $p['images'] ? array_map(fn ($i) => $siteUrl.$i['url'], $p['images']) : null, 'category' => $p['category']['name'] ?? null], fn ($v) => $v !== null),
        ['@type' => 'BreadcrumbList', 'itemListElement' => array_values(array_filter([
            ['@type' => 'ListItem', 'position' => 1, 'name' => $t('common.home'), 'item' => $siteUrl.'/'.$locale],
            ['@type' => 'ListItem', 'position' => 2, 'name' => $t('catalogue.title'), 'item' => $siteUrl.$base],
            $p['category'] ? ['@type' => 'ListItem', 'position' => 3, 'name' => $p['category']['name'], 'item' => $siteUrl.$p['category']['path']] : null,
            ['@type' => 'ListItem', 'position' => $p['category'] ? 4 : 3, 'name' => $p['name']],
        ]))],
    ]];
    $imgLabel = fn ($i) => str_replace(['{i}', '{n}'], [$i + 1, count($p['images'])], $t('product.image'));
    $alt = fn ($img, $i) => ($img['alt'] ?? '') ?: $p['name'].(count($p['images']) > 1 ? ' ('.$imgLabel($i).')' : '');
@endphp
@section('content')
<script type="application/ld+json" nonce="{{ $cspNonce ?? '' }}">{!! str_replace('<', '<', json_encode($jsonLd, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)) !!}</script>
<div class="container-wide product-page"><nav class="breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="{{ $site['systemPaths']['home'] ?? '/'.$locale }}">{{ $t('common.home') }}</a></li><li><a href="{{ $base }}">{{ $t('catalogue.title') }}</a></li>@if ($p['category'])<li><a href="{{ $p['category']['path'] }}">{{ $p['category']['name'] }}</a></li>@endif<li aria-current="page">{{ $p['name'] }}</li></ol></nav>
<div class="product-top">
@if (! count($p['images']))
<div class="gallery-main gallery-empty" aria-hidden="true">{!! icon('pulse') !!}</div>
@else
@php($cur = $p['images'][0])
<section aria-label="{{ $t('product.gallery') }}" class="gallery" data-gallery="{{ json_encode(array_map(fn ($img, $i) => ['url' => $img['url'], 'large' => $img['large'], 'srcSet' => $img['srcSet'], 'avifSrcSet' => $img['avifSrcSet'] ?? '', 'width' => $img['width'], 'height' => $img['height'], 'alt' => $alt($img, $i)], $p['images'], array_keys($p['images']))) }}" data-zoom-label="{{ $t('product.zoom') }}">
<button type="button" class="gallery-main" aria-label="{{ $t('product.zoom') }}: {{ $alt($cur, 0) }}">@include('site.picture', ['img' => $cur, 'src' => $cur['large'], 'sizes' => '(max-width: 900px) 92vw, 560px', 'alt' => $alt($cur, 0), 'width' => $cur['width'] ?? 800, 'height' => $cur['height'] ?? 600, 'fetchpriority' => 'high'])<span class="gallery-zoom" aria-hidden="true">{!! icon('search') !!}</span></button>
@if (count($p['images']) > 1)<ul class="gallery-thumbs">@foreach ($p['images'] as $i => $img)<li><button type="button"@if ($i === 0) aria-current="true"@endif aria-label="{{ $imgLabel($i) }}" data-gallery-index="{{ $i }}"><img src="{{ $img['small'] }}" alt="" loading="lazy" width="96" height="72"></button></li>@endforeach</ul>@endif
<dialog class="zoom-dialog" aria-label="{{ $alt($cur, 0) }}"><button type="button" class="btn btn-white btn-sm zoom-close">{!! icon('close') !!} {{ $t('common.close') }}</button><img src="{{ $cur['url'] }}" alt="{{ $alt($cur, 0) }}"></dialog>
</section>
@endif
<div class="product-summary"><p class="product-maker">{{ $p['manufacturer']['name'] }}</p><h1>{{ $p['name'] }}</h1>@if ($p['shortDescription'])<p class="lead">{{ $p['shortDescription'] }}</p>@endif
<div class="product-meta">@include('site.catalogue.availability', ['value' => $p['availability']])@if ($p['saleEnabled'])<span class="chip">{{ $t('product.forPurchase') }}</span>@endif @if ($p['rentalEnabled'])<span class="chip">{{ $t('product.forRental') }}</span>@endif @if ($p['maintenanceEnabled'])<span class="chip chip-outline">{!! icon('wrench') !!}{{ $t('product.maintenance') }}</span>@endif</div>
<dl class="product-facts"><div><dt>{{ $t('product.manufacturer') }}</dt><dd>{{ $p['manufacturer']['name'] }}</dd></div>@if ($p['modelNumber'])<div><dt>{{ $t('product.model') }}</dt><dd>{{ $p['modelNumber'] }}</dd></div>@endif @if ($p['sku'])<div><dt>{{ $t('product.sku') }}</dt><dd>{{ $p['sku'] }}</dd></div>@endif @if ($p['category'])<div><dt>{{ $t('product.category') }}</dt><dd><a href="{{ $p['category']['path'] }}">{{ $p['category']['name'] }}</a></dd></div>@endif</dl>
<div class="product-cta">
@if ($formLink('SALES_QUOTE', 'product.quoteSubject'))<a class="btn btn-primary" href="{{ $formLink('SALES_QUOTE', 'product.quoteSubject') }}">{{ $t('product.requestQuote') }}</a>@endif
@if ($p['rentalEnabled'] && $formLink('RENTAL', 'product.rentalSubject'))<a class="btn btn-secondary" href="{{ $formLink('RENTAL', 'product.rentalSubject') }}">{{ $t('product.requestRental') }}</a>@endif
@if ($p['maintenanceEnabled'] && $serviceLink)<a class="btn btn-secondary" href="{{ $serviceLink }}">{{ $t('product.requestMaintenance') }}</a>@endif
@if ($contact['customerServicePhone'] ?? '')<a class="btn btn-ghost-dark" href="{{ tel_href($contact['customerServicePhone']) }}">{!! icon('phone') !!}{{ $t('product.contactExpert') }}: {{ $contact['customerServicePhone'] }}</a>@endif
</div><p class="product-note">{!! icon('info') !!}{{ $t('product.medicalNote') }}</p>
@if (! $hasMain)@include('site.catalogue.docs')@endif
</div></div>
<div @if ($hasMain) class="product-details"@endif><div class="product-main">
@if (count($p['keyFeatures']))<section aria-labelledby="pf"><h2 id="pf">{{ $t('product.keyFeatures') }}</h2><ul class="check-list">@foreach ($p['keyFeatures'] as $f)<li>{!! icon('check') !!}{{ $f }}</li>@endforeach</ul></section>@endif
@if ($p['fullDescription'])<section aria-labelledby="pd"><h2 id="pd">{{ $t('product.description') }}</h2><div class="prose">{!! $p['fullDescription'] !!}</div></section>@endif
@if (count($p['specs']))<section aria-labelledby="ps"><h2 id="ps">{{ $t('product.specs') }}</h2><table class="spec-table"><caption class="visually-hidden">{{ $t('product.specs') }}: {{ $p['name'] }}</caption>@foreach ($specGroups as $g)<tbody>@foreach ($p['specs'] as $s)@if ($s['group'] === $g)<tr><th scope="row">{{ $s['label'] }}</th><td>{{ $fmtValue($s['value'], $s['unit']) }}</td></tr>@endif @endforeach</tbody>@endforeach</table><p class="small-note">{{ $t('product.specsNote') }}</p></section>@endif
@if ($p['intendedUse'])<section aria-labelledby="pu"><h2 id="pu">{{ $t('product.intendedUse') }}</h2><p class="pre">{{ $p['intendedUse'] }}</p></section>@endif
@if ($p['safetyInfo'])<section aria-labelledby="psf" class="safety-box"><h2 id="psf">{!! icon('shield') !!}{{ $t('product.safety') }}</h2><p class="pre">{{ $p['safetyInfo'] }}</p></section>@endif
@if ($p['warrantyInfo'])<section aria-labelledby="pw"><h2 id="pw">{{ $t('product.warranty') }}</h2><p class="pre">{{ $p['warrantyInfo'] }}</p></section>@endif
</div>@if ($hasMain)@include('site.catalogue.docs')@endif</div>
@if (count($p['related']))<section class="section-tight" aria-labelledby="pr"><h2 id="pr">{{ $t('product.related') }}</h2><ul class="product-grid product-grid-grid">@foreach ($p['related'] as $r)<li>@include('site.catalogue.card', ['p' => $r])</li>@endforeach</ul></section>@endif
<p class="small-note"><a href="{{ $base }}">← {{ $t('catalogue.allProducts') }}</a></p></div>
@endsection

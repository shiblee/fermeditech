@extends('site.frame')
@php
    $locale = $site['locale'];
    $nf = new \NumberFormatter($locale === 'nl' ? 'nl_NL' : 'en', \NumberFormatter::DECIMAL);
    $nf->setAttribute(\NumberFormatter::MAX_FRACTION_DIGITS, 3);
    $fmtSpec = fn ($v) => is_int($v) || is_float($v) ? $nf->format($v) : ($locale === 'nl' ? preg_replace('/(\d)\.(\d)/', '$1,$2', (string) $v) : (string) $v);
@endphp
@section('content')
<div class="page-hero"><div class="container-wide"><nav class="breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="{{ $site['systemPaths']['home'] ?? '/'.$locale }}">{{ $t('common.home') }}</a></li><li><a href="{{ $listBase }}">{{ $t('catalogue.title') }}</a></li><li aria-current="page">{{ $t('catalogue.compareTitle') }}</li></ol></nav><h1>{{ $t('catalogue.compareTitle') }}</h1></div></div>
<div class="container-wide section-tight">
@if (count($items) < 2)
<div class="empty-state">{!! icon('clipboard') !!}<p>{{ $t('catalogue.compareEmpty') }}</p><a class="btn btn-primary" href="{{ $listBase }}">{{ $t('catalogue.allProducts') }}</a></div>
@else
<div class="compare-wrap"><table class="compare-table"><caption class="visually-hidden">{{ $t('catalogue.compareTitle') }}</caption><thead><tr><td></td>@foreach ($items as $p)<th scope="col">@if ($p['image'])<img src="{{ $p['image']['small'] }}" alt="" width="160" height="120" loading="lazy">@endif<a href="{{ $p['path'] }}">{{ $p['name'] }}</a><button type="button" class="btn btn-secondary btn-sm" data-compare-remove="{{ $p['id'] }}" data-compare-base="{{ $compareBase }}">{{ $t('catalogue.remove') }}</button></th>@endforeach</tr></thead><tbody>
<tr><th scope="row">{{ $t('product.manufacturer') }}</th>@foreach ($items as $p)<td>{{ $p['manufacturer'] }}</td>@endforeach</tr>
<tr><th scope="row">{{ $t('product.category') }}</th>@foreach ($items as $p)<td>{{ $p['category']['name'] ?? '—' }}</td>@endforeach</tr>
<tr><th scope="row">{{ $t('catalogue.availability') }}</th>@foreach ($items as $p)<td>@include('site.catalogue.availability', ['value' => $p['availability']])</td>@endforeach</tr>
<tr><th scope="row">{{ $t('product.forPurchase') }}</th>@foreach ($items as $p)<td>{{ $p['saleEnabled'] ? '✓' : '—' }}</td>@endforeach</tr>
<tr><th scope="row">{{ $t('product.forRental') }}</th>@foreach ($items as $p)<td>{{ $p['rentalEnabled'] ? '✓' : '—' }}</td>@endforeach</tr>
@foreach ($attributes as $a)<tr><th scope="row">{{ $a['label'] }}{{ $a['unit'] ? ' ('.$a['unit'].')' : '' }}</th>@foreach ($items as $p)@php($v = $p['specs'][$a['key']] ?? null)<td>{{ $v === null ? '—' : (is_bool($v) ? ($v ? '✓' : '—') : $fmtSpec($v)) }}</td>@endforeach</tr>@endforeach
</tbody></table>@if (count($attributes))<p class="small-note">{{ $t('product.specsNote') }}</p>@endif</div>
@endif
</div>
@endsection

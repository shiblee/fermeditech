@extends('site.frame')
@php($size = fn ($b) => $b > 1048576 ? number_format($b / 1048576, 1, '.', '').' MB' : max(1, (int) round($b / 1024)).' KB')
@section('content')
<div class="page-hero"><div class="container"><nav class="breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="{{ $site['systemPaths']['home'] ?? '/'.$site['locale'] }}">{{ $t('common.home') }}</a></li><li aria-current="page">{{ $t('manuals.title') }}</li></ol></nav><h1>{{ $t('manuals.title') }}</h1></div></div>
<div class="container section-tight"><ul class="manual-list">@foreach ($manuals as $m)@if ($m['file'])<li><div><p class="product-maker">{{ $m['manufacturer'] }}</p><h2><a href="{{ $m['productPath'] }}">{{ $m['product'] }}</a></h2><p class="doc-meta">{{ $m['title'] }} · PDF · {{ $size($m['file']['sizeBytes']) }}{{ $m['language'] ? ' · '.$t('language.'.$m['language']) : '' }}</p></div><a class="btn btn-secondary btn-sm" href="{{ $m['file']['url'] }}" download>{!! icon('book') !!}{{ $t('product.download') }}<span class="visually-hidden">: {{ $m['title'] }}</span></a></li>@endif @endforeach</ul></div>
@endsection

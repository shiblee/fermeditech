{{-- A CMS page (app/[locale]/[[...slug]]/page.tsx). --}}
@extends('site.frame')
@section('content')
<script type="application/ld+json" nonce="{{ $cspNonce ?? '' }}">{!! str_replace('<', '<', json_encode($jsonLd, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)) !!}</script>
@if (! $isHome)
<div class="page-hero"><div class="container"><nav class="breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="{{ $homePath }}">{{ $t('common.home') }}</a></li><li aria-current="page">{{ $page['title'] }}</li></ol></nav><h1>{{ $page['title'] }}</h1>@if ($page['summary'])<p class="lead">{{ $page['summary'] }}</p>@endif</div></div>
@elseif (! $heroHeading)
<h1 class="visually-hidden">{{ $site['settings']['company']['name'] }}</h1>
@endif
@include('site.sections', ['sections' => $page['sections'], 'heroIsPageHeading' => $heroHeading])
@if ($page['reviewedAt'] && in_array($page['template'], ['medical', 'legal'], true))
<div class="container review-note">{{ $t('page.lastReviewed') }} {{ \Carbon\Carbon::parse($page['reviewedAt'])->format($site['locale'] === 'en' ? 'n/j/Y' : 'j-n-Y') }}</div>
@endif
@endsection

@extends('site.frame')
@section('content')
<div class="container notice-page"><span class="icon-circle">{!! icon('search') !!}</span><h1>{{ $t('page.notFoundTitle') }}</h1><p>{{ $t('page.notFoundText') }}</p>
@if (count($availableIn))<p>{{ $t('page.availableIn') }}</p><ul style="list-style:none;padding:0">@foreach ($availableIn as $a)<li><a href="{{ $a['path'] }}" hreflang="{{ $a['locale'] }}" lang="{{ $a['locale'] }}">{{ $a['title'] }} ({{ collect($site['languages'])->firstWhere('code', $a['locale'])['name'] ?? $a['locale'] }})</a></li>@endforeach</ul>@endif
<div class="actions"><a class="btn btn-primary" href="{{ $site['systemPaths']['home'] ?? '/'.$site['locale'] }}">{{ $t('page.backHome') }}</a></div></div>
@endsection

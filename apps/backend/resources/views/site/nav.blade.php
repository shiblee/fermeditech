{{-- components/site/MainNav.tsx: disclosure navigation (buttons with aria-expanded; js/site.js adds the behaviour). --}}
@php($here = '/'.ltrim(request()->path(), '/'))
<button type="button" class="btn btn-secondary btn-sm menu-toggle" aria-expanded="false" aria-controls="main-nav" data-label-open="{{ $t('common.menu') }}" data-label-close="{{ $t('common.close') }}">{!! icon('menu') !!}{{ $t('common.menu') }}</button>
<nav id="main-nav" class="main-nav" aria-label="{{ $t('header.mainNav') }}" data-open="false"><ul>
@foreach ($items as $item)
@if (count($item['children']))
<li class="nav-item"><button type="button" class="nav-trigger" aria-expanded="false" aria-controls="sub-{{ $item['id'] }}">{{ $item['label'] }}{!! icon('chevronDown') !!}</button><ul id="sub-{{ $item['id'] }}" class="dropdown" hidden>
@if ($item['href'])
<li><a href="{{ $item['href'] }}"@if ($item['href'] === $here) aria-current="page"@endif>{{ $item['label'] }}</a></li>
@endif
@foreach ($item['children'] as $c)
<li><a href="{{ $c['href'] ?? '#' }}"@if (($c['href'] ?? null) === $here) aria-current="page"@endif{!! external_attrs($c['external']) !!}>{{ $c['label'] }}</a></li>
@endforeach
</ul></li>
@else
<li><a class="nav-link" href="{{ $item['href'] ?? '#' }}"@if (($item['href'] ?? null) === $here) aria-current="page"@endif{!! external_attrs($item['external']) !!}>{{ $item['label'] }}</a></li>
@endif
@endforeach
</ul></nav>

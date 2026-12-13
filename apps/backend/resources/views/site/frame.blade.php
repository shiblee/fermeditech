{{-- components/site/SiteFrame.tsx: header, main and footer around every public page. --}}
@extends('site.layout')
@php
    $contact = $site['settings']['contact'];
    $company = $site['settings']['company'];
    $texts = $site['settings']['texts'];
    $address = $site['settings']['address'];
    $locale = $site['locale'];
    $contactPath = $site['systemPaths']['contact'] ?? null;
    $authLang = $locale === 'en' ? 'en' : 'nl';
    $loginPath = $authLang === 'en' ? '/en/manufacturer/login' : '/nl/fabrikant/inloggen';
    $customerLoginPath = $authLang === 'en' ? '/en/customer/login' : '/nl/klant/inloggen';
    $path = '/'.ltrim(request()->path(), '/');
    $qs = request()->getQueryString();
    $footerMenus = [['footer_services', $t('footer.services')], ['footer_resources', $t('footer.resources')], ['footer_company', $t('footer.company')], ['footer_legal', $t('footer.legal')]];
@endphp
@section('body')
<a class="skip-link" href="#main">{{ $t('common.skipToContent') }}</a>
<div class="utility-bar"><div class="container-wide"><ul class="utility-list">
@if ($contact['customerServicePhone'] ?? '')
<li>{!! icon('phone') !!}<span class="utility-hide-sm">{{ $t('header.customerService') }}:</span><a href="{{ tel_href($contact['customerServicePhone']) }}">{{ $contact['customerServicePhone'] }}</a></li>
@endif
@if ($contact['customerServiceEmail'] ?? '')
<li class="utility-hide-sm">{!! icon('mail') !!}<a href="mailto:{{ $contact['customerServiceEmail'] }}">{{ $contact['customerServiceEmail'] }}</a></li>
@endif
@if ($texts['openingHours'] ?? '')
<li class="utility-hide-sm">{!! icon('clock') !!}<span>{{ $texts['openingHours'] }}</span></li>
@endif
</ul><div class="utility-end"><a class="utility-login login-wide" href="{{ $customerLoginPath }}">{!! icon('building') !!}<span>{{ $authLang === 'en' ? 'Customer login' : 'Klant login' }}</span></a>
<a class="utility-login login-wide" href="{{ $loginPath }}">{!! icon('user') !!}<span>{{ $authLang === 'en' ? 'Manufacturer login' : 'Fabrikant login' }}</span></a>
<details class="login-menu"><summary class="utility-login">{!! icon('user') !!}<span>{{ $authLang === 'en' ? 'Login' : 'Inloggen' }}</span></summary><ul>
<li><a href="{{ $customerLoginPath }}">{!! icon('building') !!}{{ $authLang === 'en' ? 'Customer login' : 'Klant login' }}</a></li>
<li><a href="{{ $loginPath }}">{!! icon('user') !!}{{ $authLang === 'en' ? 'Manufacturer login' : 'Fabrikant login' }}</a></li>
</ul></details>
<nav aria-label="{{ $t('common.language') }}"><div class="lang-switch">
@foreach ($site['languages'] as $l)
@php($alt = collect($alternates)->firstWhere('locale', $l['code']))
<a href="{{ ($alt['path'] ?? '/'.$l['code']).($alt && $qs ? '?'.$qs : '') }}" hreflang="{{ $l['code'] }}" lang="{{ $l['code'] }}"@if ($l['code'] === $locale) aria-current="true"@endif title="{{ $l['name'] }}"><span aria-hidden="true">{{ strtoupper($l['code']) }}</span><span class="visually-hidden">{{ $l['name'] }}</span></a>
@endforeach
</div></nav></div></div></div>

<header class="site-header"><div class="container-wide">
@include('site.brand')
@include('site.nav', ['items' => $site['menus']['header'] ?? []])
<div class="header-actions">
@if ($contactPath)
<a class="btn btn-secondary btn-sm btn-request" href="{{ $contactPath }}">{{ $t('header.requestService') }}</a>
@endif
@if ($contact['emergencyPhone'] ?? '')
<a class="btn btn-danger btn-sm btn-emergency" href="{{ tel_href($contact['emergencyPhone']) }}">{!! icon('phone') !!}<span class="label-long">{{ $t('header.emergency') }}</span><span class="label-short" aria-hidden="true">24/7</span><span class="visually-hidden">: {{ $contact['emergencyPhone'] }}</span></a>
@endif
</div></div></header>

<main id="main" tabindex="-1">@yield('content')</main>

@if (empty($hasPartnersSection))
@include('site.partners', ['data' => ['title' => $t('partners.title'), 'intro' => '', 'style' => 'marquee'], 'compact' => true])
@endif

<footer class="site-footer"><div class="container-wide"><div class="footer-grid"><div class="footer-contact">
@include('site.brand')
@if ($texts['description'] ?? '')
<p>{{ $texts['description'] }}</p>
@endif
<address style="font-style:normal;margin-top:16px"><p>{{ $address['street'] }}<br>{{ $address['postalCode'] }} {{ $address['city'] }}</p>
@if ($contact['customerServicePhone'] ?? '')
<p>{{ $t('contact.customerService') }}: <a href="{{ tel_href($contact['customerServicePhone']) }}">{{ $contact['customerServicePhone'] }}</a></p>
@endif
@if ($contact['emergencyPhone'] ?? '')
<p class="emergency-line">{{ $t('contact.emergency') }}: <a href="{{ tel_href($contact['emergencyPhone']) }}">{{ $contact['emergencyPhone'] }}</a></p>
@endif
</address></div>
@foreach ($footerMenus as [$key, $heading])
@if (! empty($site['menus'][$key]))
<nav aria-labelledby="f-{{ $key }}"><h2 id="f-{{ $key }}">{{ $heading }}</h2><ul>
@foreach ($site['menus'][$key] as $i)
@php($href = $i['href'] ?? '#')
@php($current = ! $i['external'] && rtrim(preg_split('/[?#]/', $href)[0], '/') !== '' && rtrim($path, '/') === rtrim(preg_split('/[?#]/', $href)[0], '/'))
<li><a href="{{ $href }}"@if ($current) aria-current="page"@endif{!! external_attrs($i['external']) !!}>{{ $i['label'] }}</a></li>
@endforeach
</ul></nav>
@endif
@endforeach
</div><div class="footer-bottom"><span>© {{ date('Y') }} {{ rtrim($company['legalName'] ?: $company['name'], '.') }}. {{ $t('footer.rights') }}{{ $company['kvkNumber'] ? ' · KvK '.$company['kvkNumber'] : '' }}{{ $company['vatNumber'] ? ' · BTW '.$company['vatNumber'] : '' }}</span>
@if ($texts['footerNote'] ?? '')
<span>{{ $texts['footerNote'] }}</span>
@endif
</div></div></footer>

@if ($contact['emergencyPhone'] ?? '')
<div class="mobile-callbar"><a class="btn btn-danger" href="{{ tel_href($contact['emergencyPhone']) }}">{!! icon('phone') !!}{{ $t('emergency.callNow') }} 24/7</a>
@if ($contactPath)
<a class="btn btn-secondary" href="{{ $contactPath }}">{{ $t('header.requestService') }}</a>
@else
<a class="btn btn-secondary" href="{{ tel_href($contact['customerServicePhone'] ?? '') }}">{{ $t('header.customerService') }}</a>
@endif
</div>
@endif
@endsection

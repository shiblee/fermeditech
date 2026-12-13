{{-- Public website layout (apps/web app/[locale]/layout.tsx + page metadata). --}}
@php($lang = collect($site['languages'])->firstWhere('code', $site['locale'])['locale'] ?? $site['locale'])
<!DOCTYPE html>
<html lang="{{ $lang }}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="{{ asset('css/fonts.css') }}">
<link rel="stylesheet" href="{{ asset('css/site.css') }}?v={{ filemtime(public_path('css/site.css')) }}">
<style>:root{--color-primary:#1E7395;--color-primary-hover:#165C78;--color-navy:#0A2A3F;--color-tech:#2890BA;--color-tech-text:#1E7395;--color-accent:#D6323B;--color-accent-hover:#AC282E;--color-light:#EAF4F8;}</style>
<script nonce="{{ $cspNonce ?? '' }}">document.documentElement.classList.add("js");</script>
<meta name="theme-color" content="#0A2A3F">
<title>{{ $meta['title'] ?? $site['settings']['company']['name'] }}</title>
@if (($meta['description'] ?? $site['settings']['texts']['description'] ?? '') !== '')
<meta name="description" content="{{ $meta['description'] ?? $site['settings']['texts']['description'] }}">
@endif
<meta name="application-name" content="{{ $site['settings']['company']['name'] }}">
@if (! empty($comingSoon))
<meta name="robots" content="noindex, nofollow">
@elseif (isset($meta['robots']))
<meta name="robots" content="{{ $meta['robots'] }}">
@endif
@if (isset($meta['canonical']))
<link rel="canonical" href="{{ $meta['canonical'] }}">
@endif
@foreach ($meta['alternates'] ?? [] as $hreflang => $href)
<link rel="alternate" hreflang="{{ $hreflang }}" href="{{ $href }}">
@endforeach
@if (isset($meta['og']))
<meta property="og:title" content="{{ $meta['og']['title'] }}">
@if ($meta['og']['description'] ?? null)
<meta property="og:description" content="{{ $meta['og']['description'] }}">
@endif
<meta property="og:url" content="{{ $meta['og']['url'] }}">
<meta property="og:site_name" content="{{ $site['settings']['company']['name'] }}">
<meta property="og:locale" content="{{ str_replace('-', '_', $lang) }}">
@if ($meta['og']['image'] ?? null)
<meta property="og:image" content="{{ $meta['og']['image'] }}">
@endif
<meta property="og:type" content="website">
<meta name="twitter:card" content="{{ ($meta['og']['image'] ?? null) ? 'summary_large_image' : 'summary' }}">
<meta name="twitter:title" content="{{ $meta['og']['title'] }}">
@if ($meta['og']['description'] ?? null)
<meta name="twitter:description" content="{{ $meta['og']['description'] }}">
@endif
@endif
<link rel="icon" href="/icon.svg" sizes="any" type="image/svg+xml">
</head>
<body>
@if (! empty($comingSoon))
@include('site.coming-soon')
@else
@yield('body')
@endif
<script src="{{ asset('js/site.js') }}" defer></script>
@stack('scripts')
</body>
</html>

{{-- components/site/ComingSoon.tsx: shown while Settings → Features → Coming Soon is on. --}}
@php($contact = $site['settings']['contact'])
@php($texts = $site['settings']['texts'])
<main class="coming-soon" id="main"><div>
<span class="brand" style="display:inline-flex;font-size:2.25rem">@include('site.wordmark', ['name' => $site['settings']['company']['name'], 'class' => 'on-dark'])</span>
<h1>{{ $texts['comingSoonTitle'] ?: $t('comingSoon.notice') }}</h1>
@if ($texts['comingSoonText'])<p>{{ $texts['comingSoonText'] }}</p>@endif
<div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
@if ($contact['emergencyPhone'] ?? '')<a class="btn btn-danger" href="{{ tel_href($contact['emergencyPhone']) }}">{!! icon('phone') !!}{{ $t('contact.emergency') }}: {{ $contact['emergencyPhone'] }}</a>@endif
@if ($contact['customerServiceEmail'] ?? '')<a class="btn btn-white" href="mailto:{{ $contact['customerServiceEmail'] }}">{!! icon('mail') !!}{{ $contact['customerServiceEmail'] }}</a>@endif
</div>
@if ($texts['emergencyMedicalNotice'])<p class="medical-line">{{ $texts['emergencyMedicalNotice'] }}</p>@endif
<nav aria-label="{{ $t('common.language') }}" style="margin-top:32px"><div class="lang-switch">
@foreach ($site['languages'] as $l)<a href="/{{ $l['code'] }}" hreflang="{{ $l['code'] }}" lang="{{ $l['code'] }}"@if ($l['code'] === $site['locale']) aria-current="true"@else style="color:#fff"@endif>{{ strtoupper($l['code']) }}</a>@endforeach
</div></nav></div></main>

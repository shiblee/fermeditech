{{-- components/sections/Partners.tsx: partner logos, a slow marquee (pausable) or a static grid. --}}
@php($partners = \App\Services\SiteData::partners($site['locale']))
@php($compact = $compact ?? false)
@if (count($partners))
@php($id = 'partners-'.($compact ? 'strip' : 'block'))
<section class="partners{{ $compact ? ' partners-compact' : '' }}"@if ($data['title']) aria-labelledby="{{ $id }}-h"@else aria-label="Partners"@endif><div class="container">
@if ($data['title'] || $data['intro'])
<div class="partners-head">@if ($data['title'])<h2 id="{{ $id }}-h">{{ $data['title'] }}</h2>@endif @if ($data['intro'])<p>{{ $data['intro'] }}</p>@endif</div>
@endif
@if ($data['style'] === 'grid')
<ul class="partner-grid">@foreach ($partners as $p)<li><span class="partner-logo" title="{{ $p['name'] }}"><img src="{{ $p['logo']['small'] }}" alt="{{ $p['name'] }}" loading="lazy" decoding="async" width="{{ $p['logo']['width'] ?? 200 }}" height="{{ $p['logo']['height'] ?? 60 }}"></span></li>@endforeach</ul>
@else
<div class="marquee" id="{{ $id }}"><div class="marquee-track">
<ul class="marquee-list">@foreach ($partners as $p)<li><span class="partner-logo" title="{{ $p['name'] }}"><img src="{{ $p['logo']['small'] }}" alt="{{ $p['name'] }}" loading="lazy" decoding="async" width="{{ $p['logo']['width'] ?? 200 }}" height="{{ $p['logo']['height'] ?? 60 }}"></span></li>@endforeach</ul>
<ul class="marquee-list" aria-hidden="true">@foreach ($partners as $p)<li><span class="partner-logo"><img src="{{ $p['logo']['small'] }}" alt="" loading="lazy" decoding="async" width="{{ $p['logo']['width'] ?? 200 }}" height="{{ $p['logo']['height'] ?? 60 }}"></span></li>@endforeach</ul>
</div><button type="button" class="marquee-toggle" aria-controls="{{ $id }}" aria-pressed="false" data-label-pause="{{ $t('partners.pause') }}" data-label-play="{{ $t('partners.play') }}"><span aria-hidden="true">❚❚</span><span class="visually-hidden">{{ $t('partners.pause') }}</span></button></div>
@endif
</div></section>
@endif

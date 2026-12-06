{{-- MapSection + MapEmbed: nothing is loaded from OpenStreetMap until the visitor chooses to (js/site.js). --}}
@php($loc = $site['settings']['location'] ?? null)
@if ($loc)
@php($address = $site['settings']['address'])
@php($company = $site['settings']['company'])
@php($q = rawurlencode($address['street'].', '.$address['postalCode'].' '.$address['city']))
@php($d = 0.012 / max(1, $loc['zoom'] - 13))
@php($bbox = implode(',', array_map(fn ($n) => number_format($n, 5, '.', ''), [$loc['lng'] - $d * 1.6, $loc['lat'] - $d, $loc['lng'] + $d * 1.6, $loc['lat'] + $d])))
<section class="section-tight"><div class="container map-section">
@if ($data['showAddress'])
<div class="map-info">@if ($data['title'])<h2>{{ $data['title'] }}</h2>@endif @if ($data['intro'])<p>{{ $data['intro'] }}</p>@endif
<address><strong>{{ $company['legalName'] ?: $company['name'] }}</strong><br>{{ $address['street'] }}<br>{{ $address['postalCode'] }} {{ $address['city'] }}</address>
@if ($site['settings']['texts']['openingHours'])<p class="map-hours">{!! icon('clock') !!}{{ $site['settings']['texts']['openingHours'] }}</p>@endif
@if ($site['settings']['contact']['customerServicePhone'] ?? '')<p class="map-hours">{!! icon('phone') !!}<a href="{{ tel_href($site['settings']['contact']['customerServicePhone']) }}">{{ $site['settings']['contact']['customerServicePhone'] }}</a></p>@endif
<a class="btn btn-secondary" href="https://www.openstreetmap.org/directions?route=%3B{{ $loc['lat'] }}%2C{{ $loc['lng'] }}" target="_blank" rel="noopener noreferrer">{!! icon('mapPin') !!}{{ $t('map.route') }}<span class="visually-hidden"> ({{ $q }})</span></a>
</div>
@endif
<div class="map-frame" data-map-src="https://www.openstreetmap.org/export/embed.html?bbox={{ $bbox }}&amp;layer=mapnik&amp;marker={{ $loc['lat'] }},{{ $loc['lng'] }}" data-map-title="{{ str_replace('{name}', $company['name'], $t('map.title')) }}"><div class="map-placeholder"><span class="map-pin" aria-hidden="true">{!! icon('mapPin') !!}</span><button type="button" class="btn btn-primary">{{ $t('map.load') }}</button><p>{{ $t('map.consent') }}</p></div><a class="map-osm-link" href="https://www.openstreetmap.org/?mlat={{ $loc['lat'] }}&amp;mlon={{ $loc['lng'] }}#map={{ $loc['zoom'] }}/{{ $loc['lat'] }}/{{ $loc['lng'] }}" target="_blank" rel="noopener noreferrer">{{ $t('map.openOsm') }} ↗</a></div>
</div></section>
@endif

@php($contact = $site['settings']['contact'])
@php($address = $site['settings']['address'])
@php($texts = $site['settings']['texts'])
@php($loc = $site['settings']['location'] ?? null)
<section class="section-tight"><div class="container">@if ($data['title'])<h2>{{ $data['title'] }}</h2>@endif<div class="contact-grid">
@if ($data['showEmergency'] && ($contact['emergencyPhone'] ?? ''))
<div class="contact-card is-emergency"><h3><span class="icon-circle">{!! icon('alert') !!}</span>{{ $t('contact.emergency') }}</h3><dl><div><dt>{{ $t('contact.phone') }}</dt><dd><a href="{{ tel_href($contact['emergencyPhone']) }}">{{ $contact['emergencyPhone'] }}</a></dd></div></dl>
@if ($texts['emergencyMedicalNotice'])<p style="margin:16px 0 0;font-size:1rem">{{ $texts['emergencyMedicalNotice'] }}</p>@endif</div>
@endif
<div class="contact-card"><h3><span class="icon-circle">{!! icon('headset') !!}</span>{{ $t('contact.customerService') }}</h3><dl>
@if ($contact['customerServicePhone'] ?? '')<div><dt>{{ $t('contact.phone') }}</dt><dd><a href="{{ tel_href($contact['customerServicePhone']) }}">{{ $contact['customerServicePhone'] }}</a></dd></div>@endif
@if ($contact['customerServiceEmail'] ?? '')<div><dt>{{ $t('contact.email') }}</dt><dd><a href="mailto:{{ $contact['customerServiceEmail'] }}">{{ $contact['customerServiceEmail'] }}</a></dd></div>@endif
@if ($data['showHours'] && $texts['openingHours'])<div><dt>{{ $t('contact.hours') }}</dt><dd>{{ $texts['openingHours'] }}</dd></div>@endif
</dl></div>
@if (($contact['holidayPhone'] ?? '') || ($contact['holidayEmail'] ?? ''))
<div class="contact-card"><h3><span class="icon-circle">{!! icon('plane') !!}</span>{{ $t('contact.holiday') }}</h3><dl>
@if ($contact['holidayPhone'] ?? '')<div><dt>{{ $t('contact.phone') }}</dt><dd><a href="{{ tel_href($contact['holidayPhone']) }}">{{ $contact['holidayPhone'] }}</a></dd></div>@endif
@if ($contact['holidayEmail'] ?? '')<div><dt>{{ $t('contact.email') }}</dt><dd><a href="mailto:{{ $contact['holidayEmail'] }}">{{ $contact['holidayEmail'] }}</a></dd></div>@endif
</dl></div>
@endif
<div class="contact-card"><h3><span class="icon-circle">{!! icon('mapPin') !!}</span>{{ $t('contact.address') }}</h3><address style="font-style:normal">{{ $site['settings']['company']['legalName'] ?: $site['settings']['company']['name'] }}<br>{{ $address['street'] }}<br>{{ $address['postalCode'] }} {{ $address['city'] }}</address>
@if ($address['street'])
<a class="btn btn-secondary btn-sm contact-route" href="{{ $loc ? 'https://www.openstreetmap.org/directions?route=%3B'.$loc['lat'].'%2C'.$loc['lng'] : 'https://www.openstreetmap.org/search?query='.rawurlencode($address['street'].', '.$address['postalCode'].' '.$address['city']) }}" target="_blank" rel="noopener noreferrer">{!! icon('mapPin') !!}{{ $t('map.route') }}</a>
@endif
</div></div></div></section>

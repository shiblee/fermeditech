{{-- components/sections/Sections.tsx: the page-builder sections; unknown types are skipped. --}}
@foreach ($sections as $index => $s)
@php($d = $s['data'])
@php($afterHero = $index > 0 && ($sections[$index - 1]['type'] ?? null) === 'hero')
@switch($s['type'])
@case('hero')
@include('site.sections.hero', ['slides' => $d['slides'], 'asPageHeading' => ($heroIsPageHeading ?? false) && $index === 0])
@break
@case('quickLinks')
<section class="{{ $afterHero ? 'quick-links' : 'section-tight' }}"@if ($d['title']) aria-label="{{ $d['title'] }}"@endif><div class="container">
@if ($d['title'] && ! $afterHero)<h2>{{ $d['title'] }}</h2>@else<h2 class="visually-hidden">{{ $d['title'] }}</h2>@endif
<div class="quick-grid">@foreach ($d['items'] as $i)<a class="quick-card" href="{{ $i['href'] }}"><span class="icon-circle">{!! icon($i['icon']) !!}</span><span><strong>{{ $i['title'] }}</strong>@if ($i['text'])<span class="sub">{{ $i['text'] }}</span>@endif</span>{!! icon('arrowRight', 'arrow') !!}</a>@endforeach</div>
</div></section>
@break
@case('serviceCards')
<section class="section"><div class="container">
@if ($d['title'] || $d['intro'])<div class="section-head">@if ($d['title'])<h2>{{ $d['title'] }}</h2>@endif @if ($d['intro'])<p>{{ $d['intro'] }}</p>@endif</div>@endif
<ul class="card-grid" style="list-style:none;padding:0;margin:0">@foreach ($d['items'] as $i)<li class="service-card">@if ($i['image']['url'] ?? null)<img src="{{ $i['image']['url'] }}" alt="{{ $i['image']['alt'] ?? '' }}" loading="lazy" width="640" height="360">@else<span class="icon-circle">{!! icon($i['icon']) !!}</span>@endif
@if ($d['title'])<h3><a href="{{ $i['href'] }}">{{ $i['title'] }}</a></h3>@else<h2><a href="{{ $i['href'] }}">{{ $i['title'] }}</a></h2>@endif
@if ($i['text'])<p>{{ $i['text'] }}</p>@endif<span class="more" aria-hidden="true">{{ $t('common.readMore') }} {!! icon('arrowRight') !!}</span></li>@endforeach</ul>
</div></section>
@break
@case('trust')
<section class="section section-white"><div class="container">
@if ($d['title'])<div class="section-head"><h2>{{ $d['title'] }}</h2></div>@endif
<ul class="trust-grid" style="list-style:none;padding:0;margin:0">@foreach ($d['items'] as $i)<li class="trust-item"><span class="icon-circle">{!! icon($i['icon']) !!}</span><div><h3>{{ $i['title'] }}</h3>@if ($i['text'])<p>{{ $i['text'] }}</p>@endif</div></li>@endforeach</ul>
</div></section>
@break
@case('richText')
{{-- The HTML was sanitized with a strict allow-list before it was stored. --}}
<section class="section-tight"><div class="container">@if ($d['title'])<h2>{{ $d['title'] }}</h2>@endif<div class="prose">{!! $d['html'] !!}</div></div></section>
@break
@case('cta')
<section class="section-tight"><div class="container"><div class="cta-band cta-{{ $d['tone'] }}"><div><h2>{{ $d['title'] }}</h2>@if ($d['text'])<p>{{ $d['text'] }}</p>@endif</div><div class="actions">
<a class="btn {{ $d['tone'] === 'light' ? 'btn-primary' : 'btn-white' }}" href="{{ $d['primary']['href'] }}">{{ $d['primary']['label'] }}</a>
@if ($d['secondary'])<a class="btn {{ $d['tone'] === 'light' ? 'btn-secondary' : 'btn-ghost-light' }}" href="{{ $d['secondary']['href'] }}">{{ $d['secondary']['label'] }}</a>@endif
</div></div></div></section>
@break
@case('faq')
<section class="section-tight"><div class="container faq"><h2>{{ $d['title'] ?: $t('faq.title') }}</h2>
@foreach ($d['items'] as $i)<details><summary>{{ $i['question'] }}{!! icon('plus') !!}</summary><div class="answer">{{ $i['answer'] }}</div></details>@endforeach
</div></section>
@break
@case('contactInfo')
@include('site.sections.contact-info', ['data' => $d])
@break
@case('emergency')
<section class="section-tight"><div class="container emergency-panel"><div class="emergency-call"><h2>{{ $d['title'] }}</h2>@if ($d['text'])<p>{{ $d['text'] }}</p>@endif
@if ($site['settings']['contact']['emergencyPhone'] ?? '')<a class="emergency-number" href="{{ tel_href($site['settings']['contact']['emergencyPhone']) }}">{!! icon('phone') !!}{{ $site['settings']['contact']['emergencyPhone'] }}</a>@endif
</div><div class="medical-notice" role="note">{!! icon('alert') !!}<div><strong>112</strong><p>{{ $d['medicalNotice'] }}</p></div></div></div></section>
@break
@case('featuredProducts')
@include('site.sections.featured', ['data' => $d])
@break
@case('supportedEquipment')
@include('site.sections.supported', ['data' => $d])
@break
@case('contactForm')
@include('site.sections.forms', ['form' => 'contact', 'data' => $d])
@break
@case('holidayRequestForm')
@include('site.sections.forms', ['form' => 'holiday', 'data' => $d])
@break
@case('serviceRequestForm')
@include('site.sections.forms', ['form' => 'service', 'data' => $d])
@break
@case('map')
@include('site.sections.map', ['data' => $d])
@break
@case('partners')
@include('site.partners', ['data' => $d, 'compact' => false])
@break
@case('certificates')
@include('site.sections.certificates', ['data' => $d])
@break
@endswitch
@endforeach

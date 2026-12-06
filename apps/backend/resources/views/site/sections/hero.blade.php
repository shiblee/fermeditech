{{-- components/sections/Hero.tsx + HeroScene.tsx. Slides change only on a click (no autoplay, WCAG 2.2.2);
     every slide is in the page and js/site.js shows one at a time. --}}
@php($visible = array_values(array_filter($slides, fn ($s) => $s['isVisible'])))
@if (count($visible))
@php($emergencyPhone = $site['settings']['contact']['emergencyPhone'] ?? '')
@php($orbits = [['tilt' => -24, 'size' => 94, 'speed' => 26, 'molecules' => [0, 180]], ['tilt' => 36, 'size' => 80, 'speed' => 19, 'molecules' => [90]], ['tilt' => 96, 'size' => 66, 'speed' => 15, 'molecules' => [270]]])
@php($bubbles = [['x' => 14, 'delay' => 0, 'dur' => 11, 'z' => 60, 's' => 1], ['x' => 78, 'delay' => 3.5, 'dur' => 13, 'z' => -40, 's' => 0.8], ['x' => 32, 'delay' => 6, 'dur' => 12, 'z' => 20, 's' => 0.65], ['x' => 64, 'delay' => 8.5, 'dur' => 10, 'z' => 90, 's' => 0.9]])
@foreach ($visible as $n => $slide)
<section class="hero"@if (count($visible) > 1) aria-roledescription="carousel" aria-label="{{ $slide['title'] }}" data-hero-slide="{{ $n }}"@if ($n > 0) hidden @endif @endif><div class="container-wide hero-grid"><div aria-live="polite">
@if ($slide['eyebrow'])<p class="eyebrow">{{ $slide['eyebrow'] }}</p>@endif
@if ($asPageHeading)<h1>{{ $slide['title'] }}</h1>@else<h2 class="h1-like" style="color:#fff;font-size:clamp(2.25rem, 1.4rem + 3.2vw, 3.5rem)">{{ $slide['title'] }}</h2>@endif
@if ($slide['text'])<p class="lead">{{ $slide['text'] }}</p>@endif
<div class="hero-actions">@if ($slide['primaryCta'])<a class="btn btn-white" href="{{ $slide['primaryCta']['href'] }}">{{ $slide['primaryCta']['label'] }}{!! icon('arrowRight') !!}</a>@endif @if ($slide['secondaryCta'])<a class="btn btn-ghost-light" href="{{ $slide['secondaryCta']['href'] }}">{{ $slide['secondaryCta']['label'] }}</a>@endif</div>
@if (count($visible) > 1)<div class="hero-dots" role="group" aria-label="Slides">@foreach ($visible as $k => $s)<button type="button" data-hero-go="{{ $k }}"@if ($k === $n) aria-current="true"@endif aria-label="{{ $k + 1 }} / {{ count($visible) }}: {{ $s['title'] }}"></button>@endforeach</div>@endif
</div><div class="hero-visual">
@if ($slide['image']['url'] ?? null)
<picture>@if ($slide['mobileImage']['url'] ?? null)<source media="(max-width: 900px)" srcset="{{ $slide['mobileImage']['url'] }}">@endif<img src="{{ $slide['image']['url'] }}" alt="{{ $slide['image']['alt'] }}" width="800" height="840" fetchpriority="high"></picture>
@else
<div class="hero-scene" aria-hidden="true"><div class="hs-stage"><div class="hs-glow"></div>
@foreach ($orbits as $i => $o)<div class="hs-orbit" style="--tilt:{{ $o['tilt'] }}deg;--size:{{ $o['size'] }}%"><div class="hs-spin" style="--dur:{{ $o['speed'] }}s"><div class="hs-ring{{ $i === 1 ? ' is-dashed' : '' }}"></div>@foreach ($o['molecules'] as $a)<div class="hs-slot" style="--a:{{ $a }}deg"><div class="hs-face"><span class="hs-mol"><i></i><i></i><b>O₂</b></span></div></div>@endforeach</div></div>@endforeach
<div class="hs-core"><svg viewBox="0 0 260 120" fill="none"><path class="hs-pulse-track" d="M8 64h48l16-42 28 84 22-62 13 20h117"></path><path class="hs-pulse" d="M8 64h48l16-42 28 84 22-62 13 20h117" pathLength="100"></path></svg></div>
@foreach ($bubbles as $b)<span class="hs-bubble" style="--x:{{ $b['x'] }}%;--delay:{{ $b['delay'] }}s;--dur:{{ $b['dur'] }}s;--z:{{ $b['z'] }}px;--s:{{ $b['s'] }}">O₂</span>@endforeach
</div></div>
@endif
@if ($emergencyPhone)<div class="hero-card"><span class="icon-circle">{!! icon('phone') !!}</span><div><strong>{{ $t('contact.emergency') }}</strong><a href="{{ tel_href($emergencyPhone) }}">{{ $emergencyPhone }}</a></div></div>@endif
</div></div></section>
@endforeach
@endif

@php([, $res] = \App\Services\SiteData::catalogue('supported', ['locale' => $site['locale']]))
@php($items = $res['items'] ?? [])
@if (count($items))
@php($byMaker = collect($items)->groupBy('manufacturer')->sortKeysUsing(fn ($a, $b) => \App\Support\Text::compare($a, $b)))
<section class="section-tight"><div class="container">@if ($data['title'])<h2>{{ $data['title'] }}</h2>@endif @if ($data['intro'])<p class="section-intro">{{ $data['intro'] }}</p>@endif
<div class="supported-grid">@foreach ($byMaker as $maker => $list)<div class="supported-card"><h3>{{ $maker }}</h3><ul>@foreach ($list as $i)<li>@if ($i['path'])<a href="{{ $i['path'] }}">{{ $i['name'] }}</a>@else{{ $i['name'] }}@endif</li>@endforeach</ul></div>@endforeach</div>
@if ($site['systemPaths']['contact'] ?? null)<p class="small-note"><a href="{{ $site['systemPaths']['contact'] }}">{{ $t('supported.notListed') }}</a></p>@endif
</div></section>
@endif

@php([, $res] = \App\Services\SiteData::catalogue('certificates', ['locale' => $site['locale']]))
@php($items = $res['items'] ?? [])
@php($nl = $site['locale'] === 'nl')
@php($s = fn ($k, $nlText, $enText) => $site['strings'][$k] ?? ($nl ? $nlText : $enText))
@php($size = fn ($b) => $b > 1048576 ? number_format($b / 1048576, 1, '.', '').' MB' : max(1, (int) round($b / 1024)).' KB')
<section class="section-tight"@if ($data['title']) aria-labelledby="certificates-h"@endif><div class="container">@if ($data['title'])<h2 id="certificates-h">{{ $data['title'] }}</h2>@endif @if ($data['intro'])<p class="section-intro">{{ $data['intro'] }}</p>@endif
@if (! count($items))<p class="muted">{{ $s('cert.empty', 'Er zijn nog geen certificaten gepubliceerd.', 'No certificates have been published yet.') }}</p>
@else<ul class="manual-list certificate-list">@foreach ($items as $c)@if ($c['file'])<li><div class="certificate-item"><span class="icon-circle" aria-hidden="true">{!! icon('award') !!}</span><div><h3>{{ $c['title'] }}</h3><p class="doc-meta">PDF · {{ $size($c['file']['sizeBytes']) }}{{ $c['expiresAt'] ? ' · '.$s('cert.validUntil', 'Geldig tot', 'Valid until').' '.\App\Support\Dates::long(\Carbon\Carbon::parse($c['expiresAt']), $nl ? 'nl' : 'en') : '' }}</p></div></div><a class="btn btn-secondary btn-sm" href="{{ $c['file']['url'] }}" target="_blank" rel="noopener">{!! icon('book') !!}{{ $s('cert.view', 'Bekijk certificaat', 'View certificate') }}<span class="visually-hidden">: {{ $c['title'] }}</span></a></li>@endif @endforeach</ul>
@endif
</div></section>

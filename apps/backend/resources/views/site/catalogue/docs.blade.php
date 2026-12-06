@if (count($p['documents']))
<aside class="product-docs" aria-labelledby="pdoc"><h2 id="pdoc">{{ $t('product.documents') }}</h2><ul>@foreach ($p['documents'] as $d)@if ($d['file'])<li><a href="{{ $d['file']['url'] }}" download class="doc-link">{!! icon('book') !!}<span><strong>{{ $d['title'] }}</strong><span class="doc-meta">PDF · {{ $size($d['file']['sizeBytes']) }}{{ $langName($d['language']) ? ' · '.$langName($d['language']) : '' }}</span></span><span class="visually-hidden">{{ $t('product.download') }}</span></a></li>@endif @endforeach</ul></aside>
@endif

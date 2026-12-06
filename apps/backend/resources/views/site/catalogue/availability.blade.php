@php($availIcon = ['IN_STOCK' => 'check', 'LIMITED_STOCK' => 'clock', 'OUT_OF_STOCK' => 'close', 'ON_REQUEST' => 'mail', 'RENTAL_ONLY' => 'truck', 'COMING_SOON' => 'clock', 'DISCONTINUED' => 'close'])
<span class="avail avail-{{ $value }}">{!! icon($availIcon[$value] ?? 'info') !!}{{ $t('availability.'.$value) }}</span>

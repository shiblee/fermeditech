{{-- components/Picture.tsx: an <img> with an AVIF source for browsers that support it. --}}
@php
    $srcSet = $img['srcSet'] ?? '';
    $attr = fn ($name, $value) => $value === null ? '' : ' '.$name.'="'.e($value).'"';
    $tag = '<img'.$attr('src', $src).($srcSet !== '' ? $attr('srcset', $srcSet) : '').$attr('sizes', $sizes ?? null).$attr('alt', $alt)
        .$attr('loading', $loading ?? null).$attr('decoding', $decoding ?? null).$attr('width', $width).$attr('height', $height).$attr('fetchpriority', $fetchpriority ?? null).'>';
@endphp
@if (! empty($img['avifSrcSet']))<picture><source type="image/avif" srcset="{{ $img['avifSrcSet'] }}"@if (isset($sizes)) sizes="{{ $sizes }}"@endif>{!! $tag !!}</picture>@else{!! $tag !!}@endif

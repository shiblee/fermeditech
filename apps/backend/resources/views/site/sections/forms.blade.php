{{-- Forms are React components (the same code as before), mounted by build/islands.js into these placeholders. --}}
@php($pick = fn (array $prefixes) => collect($site['strings'])->filter(fn ($v, $k) => collect($prefixes)->contains(fn ($p) => str_starts_with($k, $p)))->all())
@php($contact = $site['settings']['contact'])
@if ($form === 'contact')
<section class="section-tight section-form" id="contactformulier"><div class="container"><div data-island="ContactForm" data-props="{{ json_encode(['labels' => (object) $pick(['form.']), 'locale' => $site['locale'], 'inquiryType' => $data['inquiryType'], 'privacyHref' => $site['systemPaths']['privacy'] ?? null, 'title' => $data['title'], 'intro' => $data['intro']]) }}"></div></div></section>
@elseif ($form === 'service')
<section class="section-tight" id="service-aanvragen"><div class="container"><div data-island="ServiceRequestForm" data-props="{{ json_encode(['labels' => (object) $pick(['form.', 'svc.']), 'locale' => $site['locale'], 'defaultType' => $data['defaultType'], 'showTypeChoice' => $data['showTypeChoice'], 'emergencyPhone' => ($contact['emergencyPhone'] ?? '') ?: null, 'emergencyHref' => ($contact['emergencyPhone'] ?? '') ? tel_href($contact['emergencyPhone']) : null, 'title' => $data['title'], 'intro' => $data['intro']]) }}"></div></div></section>
@elseif ($form === 'holiday' && ($site['settings']['features']['holidayDelivery'] ?? false))
<section class="section-tight" id="aanvragen"><div class="container"><div data-island="HolidayRequestForm" data-props="{{ json_encode(['labels' => (object) $pick(['form.', 'svc.', 'hol.']), 'locale' => $site['locale'], 'privacyHref' => $site['systemPaths']['privacy'] ?? null, 'holidayPhone' => ($contact['holidayPhone'] ?? '') ?: (($contact['emergencyPhone'] ?? '') ?: null), 'title' => $data['title'], 'intro' => $data['intro']]) }}"></div></div></section>
@endif
@once
@push('scripts')
<script type="module" src="{{ asset('build/islands.js') }}?v={{ @filemtime(public_path('build/islands.js')) }}"></script>
@endpush
@endonce

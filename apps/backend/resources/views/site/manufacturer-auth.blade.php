{{-- components/manufacturer-auth/AuthPage.tsx: the forms are the React components (build/islands.js). --}}
@extends('site.frame')
@php($contact = $site['settings']['contact'])
@section('content')
<section class="auth-section"><div class="container auth-layout"><div class="auth-main"><p class="auth-eyebrow">{!! icon('award') !!}{{ $a('label') }}</p>
<div data-island="{{ ['login' => 'LoginForm', 'forgot' => 'ForgotForm', 'newPassword' => 'NewPasswordForm'][$page] }}" data-props="{{ json_encode(['lang' => $lang]) }}"><div class="form-card auth-card" aria-busy="true"></div></div>
<p class="auth-secure">{!! icon('lock') !!}{{ $a('secure') }}</p></div>
<aside class="auth-aside" aria-label="{{ $a('helpTitle') }}">
@if ($page === 'login')<div class="auth-benefits"><h2>{{ $a('benefitsTitle') }}</h2><ul>@foreach ([['cart', 'benefit1'], ['mapPin', 'benefit2'], ['clock', 'benefit3']] as [$ic, $key])<li><span class="auth-benefit-icon">{!! icon($ic) !!}</span>{{ $a($key) }}</li>@endforeach</ul></div>@endif
<div class="auth-help"><h2>{{ $a('helpTitle') }}</h2><p>{{ $a('helpText') }}</p>
@if ($contact['customerServicePhone'] ?? '')<p class="auth-help-line">{!! icon('phone') !!}<a href="{{ tel_href($contact['customerServicePhone']) }}">{{ $contact['customerServicePhone'] }}</a></p>@endif
@if ($contact['customerServiceEmail'] ?? '')<p class="auth-help-line">{!! icon('mail') !!}<a href="mailto:{{ $contact['customerServiceEmail'] }}">{{ $contact['customerServiceEmail'] }}</a></p>@endif
</div></aside></div></section>
@endsection
@once
@push('scripts')
<script type="module" src="{{ asset('build/islands.js') }}?v={{ @filemtime(public_path('build/islands.js')) }}"></script>
@endpush
@endonce

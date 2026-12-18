{{-- The admin panel and the manufacturer area: one HTML shell; public/build/app.js shows the screen for the address. --}}
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>{{ $title }}</title>
<link rel="stylesheet" href="{{ asset('css/fonts.css') }}?v={{ @filemtime(public_path('css/fonts.css')) }}">
<link rel="stylesheet" href="{{ asset('css/admin.css') }}?v={{ @filemtime(public_path('css/admin.css')) }}">
<link rel="icon" href="/icon.svg" sizes="any" type="image/svg+xml">
<script type="module" src="{{ asset('build/app.js') }}?v={{ @filemtime(public_path('build/app.js')) }}"></script>
</head>
<body><div id="app"></div></body>
</html>

<?php

// View helpers for the public website (Blade). Same output as the React components they replace.

if (! function_exists('icon')) {
    /** Inline SVG stroke icon (components/Icon.tsx): decorative unless a label is given. */
    function icon(string $name, ?string $class = null, ?string $label = null): string
    {
        static $paths = null;
        $paths ??= json_decode(file_get_contents(resource_path('data/icons.json')), true);
        $d = $paths[$name] ?? $paths['info'];
        $attrs = $label !== null
            ? ' role="img" aria-label="'.e($label).'"'
            : ' aria-hidden="true"';

        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
            .($class ? ' class="'.e($class).'"' : '').$attrs.' focusable="false"><path d="'.e($d).'"></path></svg>';
    }
}

if (! function_exists('tel_href')) {
    /** "036 230 28 98" → "tel:+31362302898" (lib/format.ts telHref). */
    function tel_href(?string $phone): string
    {
        $digits = preg_replace('/[^\d+]/', '', (string) $phone);
        if (str_starts_with($digits, '+')) {
            return "tel:{$digits}";
        }
        if (str_starts_with($digits, '00')) {
            return 'tel:+'.substr($digits, 2);
        }
        if (str_starts_with($digits, '0')) {
            return 'tel:+31'.substr($digits, 1);
        }

        return "tel:{$digits}";
    }
}

if (! function_exists('external_attrs')) {
    /** rel/target for links that open another site. */
    function external_attrs(bool $external): string
    {
        return $external ? ' rel="noopener noreferrer" target="_blank"' : '';
    }
}

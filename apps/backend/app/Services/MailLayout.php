<?php

namespace App\Services;

/**
 * The look of every e-mail: the website's logo, colours (Settings::BRANDING) and fonts (Plus Jakarta Sans for
 * headings, Inter for text, with safe fallbacks for mail programs that cannot load web fonts). Table-based with
 * inline styles, so it shows the same in Outlook, Gmail and Apple Mail, and narrows on phones.
 *
 * Parts (all already escaped HTML except where noted): preheader, category, heading, status, paragraphs (list),
 * closing (list, after the details and note), code, details (list of [label, value]), note ([label, value] or null), stepsTitle, steps (list), action
 * ([label, url] or null), help (list of [label, value-html]), emergency (html or ''), footerNote, lang.
 */
final class MailLayout
{
    public static function html(array $p): string
    {
        $b = Settings::BRANDING;
        $navy = $b['navy'];
        $primary = $b['primary'];
        $tech = $b['tech'];
        $accent = $b['accent'];
        $light = '#e9f4f8';
        $text = '#14243a';
        $muted = '#64748b';
        $border = '#d9e2ec';
        $origin = rtrim((string) config('fermeditech.web_origin'), '/');
        $heading = "'Plus Jakarta Sans','Segoe UI',Helvetica,Arial,sans-serif";
        $body = "Inter,'Segoe UI',Helvetica,Arial,sans-serif";
        $company = Settings::COMPANY;
        $addr = $company['address'];
        $year = now()->year;
        $site = preg_replace('#^https?://#', '', $origin);

        $status = $p['status'] !== ''
            ? '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr><td style="background:'.$light.';color:'.$primary.';border-radius:999px;padding:6px 14px;font:700 13px/1.2 '.$body.'">&#9679;&nbsp; '.$p['status'].'</td></tr></table>'
            : '';
        $paragraphs = implode('', array_map(fn ($x) => '<p style="margin:0 0 16px;font:400 16px/1.6 '.$body.';color:'.$text.'">'.$x.'</p>', $p['paragraphs']));

        $closing = implode('', array_map(fn ($x) => '<p style="margin:0 0 16px;font:400 16px/1.6 '.$body.';color:'.$text.'">'.$x.'</p>', $p['closing'] ?? []));
        $code = $p['code'] !== ''
            ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td align="center" style="background:'.$light.';border:2px dashed '.$tech.';border-radius:12px;padding:22px 12px">'
                .'<div style="font:600 12px/1 '.$body.';letter-spacing:.12em;text-transform:uppercase;color:'.$muted.';margin-bottom:10px">'.($p['lang'] === 'nl' ? 'Uw code' : 'Your code').'</div>'
                .'<div style="font:800 36px/1 '.$heading.';letter-spacing:10px;color:'.$navy.'">'.$p['code'].'</div></td></tr></table>'
            : '';

        $details = '';
        if ($p['details']) {
            $rows = '';
            foreach ($p['details'] as $i => [$label, $value]) {
                $line = $i ? 'border-top:1px solid '.$border.';' : '';
                $rows .= '<tr><td class="dl" style="'.$line.'padding:12px 16px;width:38%;vertical-align:top;font:500 14px/1.5 '.$body.';color:'.$muted.'">'.$label.'</td>'
                    .'<td class="dv" style="'.$line.'padding:12px 16px;vertical-align:top;font:600 15px/1.5 '.$body.';color:'.$text.';word-break:break-word">'.$value.'</td></tr>';
            }
            $details = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;border:1px solid '.$border.';border-radius:12px;border-collapse:separate;background:#fbfdfe">'.$rows.'</table>';
        }

        $note = $p['note']
            ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td style="border-left:4px solid '.$tech.';background:#f5f9fb;border-radius:0 10px 10px 0;padding:14px 18px">'
                .'<div style="font:700 13px/1.4 '.$body.';color:'.$primary.';margin-bottom:6px">'.$p['note'][0].'</div>'
                .'<div style="font:400 15px/1.6 '.$body.';color:'.$text.'">'.$p['note'][1].'</div></td></tr></table>'
            : '';

        $button = $p['action']
            ? '<table role="presentation" cellpadding="0" cellspacing="0" class="btn" style="margin:8px 0 12px"><tr><td align="center" bgcolor="'.$primary.'" style="border-radius:10px;background:'.$primary.'">'
                .'<a href="'.$p['action'][1].'" style="display:inline-block;padding:15px 30px;font:700 16px/1 '.$body.';color:#ffffff;text-decoration:none;border-radius:10px">'.$p['action'][0].'&nbsp;&nbsp;&rarr;</a></td></tr></table>'
                .'<p style="margin:0 0 24px;font:400 13px/1.5 '.$body.';color:'.$muted.'">'.($p['lang'] === 'nl' ? 'Werkt de knop niet? Kopieer deze link naar uw browser:' : 'Button not working? Copy this link into your browser:')
                .'<br><a href="'.$p['action'][1].'" style="color:'.$primary.';word-break:break-all">'.$p['action'][1].'</a></p>'
            : '';

        $steps = '';
        if ($p['steps']) {
            $rows = '';
            foreach ($p['steps'] as $i => $s) {
                $rows .= '<tr><td style="width:36px;padding:0 0 12px;vertical-align:top"><div style="width:26px;height:26px;border-radius:13px;background:'.$light.';color:'.$primary.';font:700 13px/26px '.$body.';text-align:center">'.($i + 1).'</div></td>'
                    .'<td style="padding:3px 0 12px;vertical-align:top;font:400 15px/1.5 '.$body.';color:'.$text.'">'.$s.'</td></tr>';
            }
            $steps = '<div style="font:700 16px/1.3 '.$heading.';color:'.$navy.';margin:8px 0 14px">'.$p['stepsTitle'].'</div>'
                .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px">'.$rows.'</table>';
        }

        $help = '';
        if ($p['help']) {
            $cells = implode('', array_map(fn ($h) => '<tr><td style="padding:3px 12px 3px 0;font:400 14px/1.5 '.$body.';color:'.$muted.';width:40%;vertical-align:top">'.$h[0].'</td><td style="padding:3px 0;font:600 14px/1.5 '.$body.';color:'.$text.'">'.$h[1].'</td></tr>', $p['help']));
            $help = '<tr><td class="px" style="padding:0 40px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f8fa;border-radius:12px"><tr><td style="padding:18px 20px">'
                .'<div style="font:700 15px/1.3 '.$heading.';color:'.$navy.';margin-bottom:8px">'.($p['lang'] === 'nl' ? 'Hulp nodig?' : 'Need help?').'</div>'
                .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">'.$cells.'</table>'
                .($p['emergency'] !== '' ? '<div style="margin-top:12px;padding-top:12px;border-top:1px solid '.$border.';font:400 14px/1.5 '.$body.';color:'.$text.'"><span style="color:'.$accent.';font-weight:700">&#9679;</span>&nbsp; '.$p['emergency'].'</div>' : '')
                .'</td></tr></table></td></tr>';
        }

        $fonts = "@font-face{font-family:'Plus Jakarta Sans';font-weight:600 800;font-style:normal;src:url('{$origin}/fonts/d8aeca813a9ab546-s.woff2') format('woff2')}"
            ."@font-face{font-family:Inter;font-weight:100 900;font-style:normal;src:url('{$origin}/fonts/07c7676b89ed2778-s.woff2') format('woff2')}";

        return '<!doctype html><html lang="'.$p['lang'].'" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            .'<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>'.$p['heading'].'</title>'
            .'<style>'.$fonts.'a{color:'.$primary.'}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:24px!important}.btn,.btn td,.btn a{width:100%!important;display:block!important;text-align:center!important;box-sizing:border-box}.dl,.dv{display:block!important;width:auto!important}.dv{border-top:0!important;padding-top:0!important}}</style></head>'
            .'<body style="margin:0;padding:0;background:#eef3f6;-webkit-text-size-adjust:100%">'
            .'<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">'.$p['preheader'].str_repeat('&#8199;&#847; ', 40).'</div>'
            .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3f6"><tr><td align="center" style="padding:28px 12px">'
            .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">'
            // Header: logo and the part of Fermeditech this is about.
            .'<tr><td style="padding:0 4px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'
            .'<td><a href="'.$origin.'" style="text-decoration:none"><img src="'.$origin.'/images/email/fermeditech-logo.png" width="168" height="32" alt="Fermeditech" style="display:block;border:0;width:168px;height:32px;font:800 26px/32px '.$heading.';color:'.$tech.'"></a></td>'
            .'<td align="right" style="font:600 12px/1.2 '.$body.';letter-spacing:.1em;text-transform:uppercase;color:'.$muted.'">'.$p['category'].'</td>'
            .'</tr></table></td></tr>'
            // Card.
            .'<tr><td style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(10,42,63,.08)">'
            .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">'
            .'<tr><td style="height:5px;line-height:5px;font-size:0;background:'.$tech.';background-image:linear-gradient(90deg,'.$tech.' 0%,'.$primary.' 70%,'.$accent.' 100%);border-radius:16px 16px 0 0">&nbsp;</td></tr>'
            .'<tr><td class="px" style="padding:36px 40px 12px">'
            .'<h1 class="h1" style="margin:0 0 16px;font:800 28px/1.25 '.$heading.';letter-spacing:-.015em;color:'.$navy.'">'.$p['heading'].'</h1>'
            .$status.$paragraphs.$code.$details.$note.$closing.$button.$steps
            .'</td></tr>'
            .$help
            .'</table></td></tr>'
            // Footer.
            .'<tr><td style="padding:24px 8px 8px" align="center">'
            .'<p style="margin:0 0 6px;font:700 14px/1.5 '.$body.';color:'.$navy.'">'.self::e($company['legalName']).'</p>'
            .'<p style="margin:0 0 6px;font:400 13px/1.6 '.$body.';color:'.$muted.'">'.self::e($addr['street'].', '.$addr['postalCode'].' '.$addr['city']).' &middot; <a href="'.$origin.'" style="color:'.$primary.';text-decoration:none">'.self::e($site).'</a></p>'
            .'<p style="margin:0;font:400 12px/1.6 '.$body.';color:#94a3b8">'.$p['footerNote'].'<br>&copy; '.$year.' '.self::e($company['legalName']).'</p>'
            .'</td></tr>'
            .'</table></td></tr></table></body></html>';
    }

    private static function e(string $s): string
    {
        return htmlspecialchars($s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }
}

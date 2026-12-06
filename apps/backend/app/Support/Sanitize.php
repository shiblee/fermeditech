<?php

namespace App\Support;

use DOMDocument;
use DOMElement;
use DOMXPath;
use Symfony\Component\HtmlSanitizer\HtmlSanitizer;
use Symfony\Component\HtmlSanitizer\HtmlSanitizerConfig;

/**
 * Rich-text sanitizer (core/sanitize.ts): an allow-list, so no scripts, styles, event handlers, iframes or
 * javascript: links. Images only from our own media store; external https links open in a new tab.
 */
final class Sanitize
{
    private static ?HtmlSanitizer $sanitizer = null;

    private static function sanitizer(): HtmlSanitizer
    {
        if (self::$sanitizer) {
            return self::$sanitizer;
        }
        $c = (new HtmlSanitizerConfig)
            ->allowLinkSchemes(['https', 'mailto', 'tel'])
            ->allowRelativeLinks()
            ->allowRelativeMedias()
            ->allowMediaSchemes([])
            ->withMaxInputLength(200000);
        foreach (['p', 'h2', 'h3', 'h4', 'strong', 'em', 'u', 's', 'ul', 'ol', 'li', 'blockquote', 'br', 'hr', 'table', 'thead', 'tbody', 'tr', 'figure', 'figcaption', 'code'] as $tag) {
            $c = $c->allowElement($tag);
        }
        $c = $c->allowElement('a', ['href', 'target', 'rel'])
            ->allowElement('img', ['src', 'alt', 'width', 'height', 'loading'])
            ->allowElement('th', ['scope', 'colspan', 'rowspan'])
            ->allowElement('td', ['colspan', 'rowspan']);

        return self::$sanitizer = new HtmlSanitizer($c);
    }

    private const ALLOWED = ['p', 'h2', 'h3', 'h4', 'strong', 'em', 'u', 's', 'a', 'ul', 'ol', 'li', 'blockquote', 'br', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img', 'figure', 'figcaption', 'code'];

    /** Elements removed together with their content; any other element that is not allowed keeps its text. */
    private const DROP = ['script', 'style', 'textarea', 'option', 'noscript', 'template'];

    /** Unwraps elements that are not allowed (as sanitize-html does): their text and allowed children stay. */
    private static function unwrapDisallowed(string $html): string
    {
        if (! preg_match('/<[a-z]/i', $html)) {
            return $html;
        }
        $doc = new DOMDocument;
        @$doc->loadHTML('<?xml encoding="utf-8"?><div id="__root">'.$html.'</div>', LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD);
        $root = $doc->getElementById('__root');
        if (! $root) {
            return $html;
        }
        $walk = function (\DOMNode $node) use (&$walk) {
            foreach (iterator_to_array($node->childNodes) as $child) {
                if (! $child instanceof DOMElement) {
                    continue;
                }
                $walk($child);
                $tag = strtolower($child->tagName);
                if (in_array($tag, self::DROP, true)) {
                    $child->parentNode->removeChild($child);
                } elseif (! in_array($tag, self::ALLOWED, true)) {
                    while ($child->firstChild) {
                        $child->parentNode->insertBefore($child->firstChild, $child);
                    }
                    $child->parentNode->removeChild($child);
                }
            }
        };
        $walk($root);
        $out = '';
        foreach ($root->childNodes as $n) {
            $out .= $doc->saveHTML($n);
        }

        return $out;
    }

    public static function richText(string $html): string
    {
        $clean = self::sanitizer()->sanitize(self::unwrapDisallowed($html));
        if ($clean === '' || (! str_contains($clean, '<a') && ! str_contains($clean, '<img'))) {
            return $clean;
        }
        $doc = new DOMDocument;
        @$doc->loadHTML('<?xml encoding="utf-8"?><div id="__root">'.$clean.'</div>', LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD);
        $xp = new DOMXPath($doc);
        foreach (iterator_to_array($xp->query('//img')) as $img) {
            /** @var DOMElement $img */
            if (! str_starts_with($img->getAttribute('src'), '/media/')) {
                $img->parentNode->removeChild($img); // images only from our own media store
            } else {
                $img->setAttribute('loading', 'lazy');
            }
        }
        foreach ($xp->query('//a') as $a) {
            /** @var DOMElement $a */
            $href = $a->getAttribute('href');
            foreach (['target', 'rel'] as $attr) {
                $a->removeAttribute($attr);
            }
            if (preg_match('#^https://#', $href)) {
                $a->setAttribute('target', '_blank');
                $a->setAttribute('rel', 'noopener noreferrer');
            }
        }
        $root = $doc->getElementById('__root');
        $out = '';
        foreach ($root->childNodes as $n) {
            $out .= $doc->saveHTML($n);
        }

        return $out;
    }
}

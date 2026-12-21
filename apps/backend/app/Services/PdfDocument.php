<?php

namespace App\Services;

/**
 * A small PDF writer for generated documents (invoices): A4 pages with text in Helvetica / Helvetica-Bold
 * (WinAnsi, so € and accented letters work), lines and filled boxes. No external library needed.
 * Coordinates are in points from the top-left corner of the page.
 */
final class PdfDocument
{
    public const WIDTH = 595.28;

    public const HEIGHT = 841.89;

    /** Glyph widths (1/1000 em) of ASCII 32–126; other characters count as 556. */
    private const W = [
        false => [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
            1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
            333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584],
        true => [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
            975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
            333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584],
    ];

    /** @var string[] content stream per page */
    private array $pages = [];

    private int $page = -1;

    public function __construct(private string $title = '') {}

    public function addPage(): void
    {
        $this->pages[] = '';
        $this->page = count($this->pages) - 1;
    }

    /** Text width in points. */
    public static function width(string $text, float $size, bool $bold = false): float
    {
        $w = 0;
        foreach (mb_str_split($text) as $ch) {
            $o = mb_ord($ch);
            $w += ($o >= 32 && $o <= 126) ? self::W[$bold][$o - 32] : 556;
        }

        return $w * $size / 1000;
    }

    /** Splits text into lines no wider than $max (words longer than a line are cut). */
    public static function wrap(string $text, float $size, float $max, bool $bold = false): array
    {
        $out = [];
        foreach (preg_split('/\R/u', $text) as $para) {
            $line = '';
            foreach (preg_split('/\s+/u', trim($para)) as $word) {
                $try = $line === '' ? $word : "{$line} {$word}";
                if (self::width($try, $size, $bold) <= $max) {
                    $line = $try;
                    continue;
                }
                if ($line !== '') {
                    $out[] = $line;
                }
                while (self::width($word, $size, $bold) > $max && mb_strlen($word) > 1) {
                    $n = max(1, (int) floor(mb_strlen($word) * $max / self::width($word, $size, $bold)));
                    $out[] = mb_substr($word, 0, $n);
                    $word = mb_substr($word, $n);
                }
                $line = $word;
            }
            $out[] = $line;
        }

        return $out;
    }

    private static function rgb(string $hex): string
    {
        $h = ltrim($hex, '#');

        return sprintf('%.3F %.3F %.3F', hexdec(substr($h, 0, 2)) / 255, hexdec(substr($h, 2, 2)) / 255, hexdec(substr($h, 4, 2)) / 255);
    }

    private static function encode(string $text): string
    {
        $s = @iconv('UTF-8', 'Windows-1252//TRANSLIT', $text);
        if ($s === false) {
            $s = preg_replace('/[^\x20-\x7E]/', '?', $text);
        }

        return strtr($s, ['\\' => '\\\\', '(' => '\\(', ')' => '\\)', "\r" => '', "\n" => ' ']);
    }

    /** Text with its baseline at $y; $align: left (x = start), right (x = end) or center. */
    public function text(float $x, float $y, string $text, float $size = 10, bool $bold = false, string $color = '#1F2933', string $align = 'left'): void
    {
        if ($text === '') {
            return;
        }
        if ($align !== 'left') {
            $w = self::width($text, $size, $bold);
            $x -= $align === 'right' ? $w : $w / 2;
        }
        $this->pages[$this->page] .= sprintf("BT /%s %.2F Tf %s rg %.2F %.2F Td (%s) Tj ET\n", $bold ? 'F2' : 'F1', $size, self::rgb($color), $x, self::HEIGHT - $y, self::encode($text));
    }

    public function line(float $x1, float $y1, float $x2, float $y2, string $color = '#D5DDE3', float $width = 0.75): void
    {
        $this->pages[$this->page] .= sprintf("%s RG %.2F w %.2F %.2F m %.2F %.2F l S\n", self::rgb($color), $width, $x1, self::HEIGHT - $y1, $x2, self::HEIGHT - $y2);
    }

    /** A filled box with its top-left corner at ($x, $y). */
    public function box(float $x, float $y, float $w, float $h, string $color): void
    {
        $this->pages[$this->page] .= sprintf("%s rg %.2F %.2F %.2F %.2F re f\n", self::rgb($color), $x, self::HEIGHT - $y - $h, $w, $h);
    }

    /** The finished PDF file. */
    public function output(): string
    {
        $objects = [];
        $objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
        $objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
        $objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
        $objects[5] = '<< /Title ('.self::encode($this->title).') /Producer (Fermeditech) /CreationDate (D:'.gmdate('YmdHis').'Z) >>';
        $kids = [];
        $n = 6;
        foreach ($this->pages as $content) {
            $stream = function_exists('gzcompress') ? gzcompress($content, 6) : $content;
            $filter = function_exists('gzcompress') ? ' /Filter /FlateDecode' : '';
            $objects[$n] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '.self::WIDTH.' '.self::HEIGHT.'] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '.($n + 1).' 0 R >>';
            $objects[$n + 1] = '<< /Length '.strlen($stream).$filter." >>\nstream\n".$stream."\nendstream";
            $kids[] = "{$n} 0 R";
            $n += 2;
        }
        $objects[2] = '<< /Type /Pages /Kids ['.implode(' ', $kids).'] /Count '.count($kids).' >>';
        ksort($objects);
        $pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
        $offsets = [];
        foreach ($objects as $i => $body) {
            $offsets[$i] = strlen($pdf);
            $pdf .= "{$i} 0 obj\n{$body}\nendobj\n";
        }
        $xref = strlen($pdf);
        $pdf .= 'xref'."\n0 ".(count($objects) + 1)."\n0000000000 65535 f \n";
        foreach ($offsets as $o) {
            $pdf .= sprintf("%010d 00000 n \n", $o);
        }

        return $pdf.'trailer'."\n<< /Size ".(count($objects) + 1)." /Root 1 0 R /Info 5 0 R >>\nstartxref\n{$xref}\n%%EOF\n";
    }
}

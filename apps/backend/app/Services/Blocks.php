<?php

namespace App\Services;

/**
 * Page sections (packages/shared blocks.ts). The section schemas are exported from the shared package as JSON
 * Schema (resources/data/blocks.json), so the Node.js and Laravel versions validate sections the same way.
 * parse() validates, trims text, fills defaults and drops unknown fields, like zod's parse.
 */
final class Blocks
{
    private static ?array $data = null;

    private static function data(): array
    {
        return self::$data ??= json_decode(file_get_contents(resource_path('data/blocks.json')), true, 512, JSON_THROW_ON_ERROR);
    }

    public static function types(): array
    {
        return array_keys(self::data()['schemas']);
    }

    public static function defaults(): array
    {
        return self::data()['defaults'];
    }

    public static function labels(): array
    {
        return self::data()['labels'];
    }

    /** @return array{success: bool, data?: mixed, error?: string} */
    public static function parse(string $type, mixed $data): array
    {
        $schema = self::data()['schemas'][$type] ?? null;
        if (! $schema) {
            return ['success' => false, 'error' => "Unknown section type \"{$type}\""];
        }
        $errors = [];
        $out = self::check($schema, $data, [], $errors, false);

        return $errors ? ['success' => false, 'error' => implode('; ', $errors)] : ['success' => true, 'data' => $out];
    }

    /** Link targets: a site path, an https:// URL, tel: or mailto: (safeHref). */
    private static function safeHref(string $v): bool
    {
        return str_starts_with($v, '/') || preg_match('#^https://#', $v) || preg_match('/^(tel|mailto):/', $v);
    }

    private static function check(array $s, mixed $v, array $path, array &$errors, bool $present = true): mixed
    {
        $at = function (string $msg) use (&$errors, $path) {
            $errors[] = implode('.', $path).': '.$msg;
        };
        if (isset($s['anyOf'])) {
            foreach ($s['anyOf'] as $option) {
                $e = [];
                $r = self::check($option, $v, $path, $e);
                if (! $e) {
                    return $r;
                }
            }
            $at('Invalid input');

            return $v;
        }
        $type = $s['type'] ?? null;
        $key = end($path);
        switch ($type) {
            case 'object':
                if (! is_array($v) || array_is_list($v) && $v !== []) {
                    $at('Expected object');

                    return $v;
                }
                $out = [];
                foreach ($s['properties'] ?? [] as $name => $prop) {
                    if (array_key_exists($name, $v)) {
                        $out[$name] = self::check($prop, $v[$name], [...$path, $name], $errors);
                    } elseif (array_key_exists('default', $prop)) {
                        $out[$name] = $prop['default'];
                    } elseif (in_array($name, $s['required'] ?? [], true)) {
                        $errors[] = implode('.', [...$path, $name]).': Required';
                    }
                }

                return (object) $out;
            case 'array':
                if (! is_array($v) || ! array_is_list($v)) {
                    $at('Expected array');

                    return $v;
                }
                if (isset($s['minItems']) && count($v) < $s['minItems']) {
                    $at("Too small: expected at least {$s['minItems']} items");
                }
                if (isset($s['maxItems']) && count($v) > $s['maxItems']) {
                    $at("Too big: expected at most {$s['maxItems']} items");
                }

                $out = [];
                foreach ($v as $i => $item) {
                    $out[] = self::check($s['items'] ?? [], $item, [...$path, $i], $errors);
                }

                return $out;
            case 'string':
                if (! is_string($v)) {
                    $at('Expected string');

                    return $v;
                }
                // Text fields are trimmed (as zod's .trim()); rich-text HTML and image addresses are kept as given.
                if (! in_array($key, ['html', 'url'], true)) {
                    $v = trim($v);
                }
                if (isset($s['minLength']) && mb_strlen($v) < $s['minLength']) {
                    $at("Too small: expected at least {$s['minLength']} characters");
                }
                if (isset($s['maxLength']) && mb_strlen($v) > $s['maxLength']) {
                    $at("Too big: expected at most {$s['maxLength']} characters");
                }
                if (isset($s['enum']) && ! in_array($v, $s['enum'], true)) {
                    $at('Invalid option');
                }
                if (($s['format'] ?? '') === 'uuid' && ! \Illuminate\Support\Str::isUuid($v)) {
                    $at('Invalid UUID');
                }
                if ($key === 'href' && ! self::safeHref($v)) {
                    $at('Link must be a site path (/...), an https:// URL, tel: or mailto:');
                }

                return $v;
            case 'integer':
            case 'number':
                if (! is_int($v) && ! ($type === 'number' && is_float($v))) {
                    $at('Expected number');

                    return $v;
                }
                if (isset($s['minimum']) && $v < $s['minimum']) {
                    $at("Too small: expected at least {$s['minimum']}");
                }
                if (isset($s['maximum']) && $v > $s['maximum']) {
                    $at("Too big: expected at most {$s['maximum']}");
                }

                return $v;
            case 'boolean':
                if (! is_bool($v)) {
                    $at('Expected boolean');
                }

                return $v;
            case 'null':
                if ($v !== null) {
                    $at('Expected null');
                }

                return null;
            default:
                return $v;
        }
    }
}

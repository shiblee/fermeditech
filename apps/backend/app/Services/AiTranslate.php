<?php

namespace App\Services;

use App\Exceptions\ApiError;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Optional AI translation drafts (modules/ai/translate.ts). Only human-readable strings are sent; links, images,
 * ids and settings are copied unchanged. The result is only a draft a person reviews and publishes.
 */
final class AiTranslate
{
    private const LANG_NAME = ['nl' => 'Dutch (Netherlands)', 'en' => 'English (UK spelling)'];

    /** Keys whose values are never translated. */
    private const SKIP_KEYS = ['href', 'url', 'image', 'mobileImage', 'icon', 'type', 'inquiryType', 'defaultType', 'style', 'tone', 'productIds', 'mediaId', 'id', 'canonical', 'ogImage', 'robots', 'slug', 'background'];

    /** Tests replace the translator: fn (array $strings, string $from, string $to, string $context) => array. */
    public static ?\Closure $translator = null;

    public static function available(): bool
    {
        try {
            self::assertAvailable();

            return true;
        } catch (ApiError) {
            return false;
        }
    }

    public static function assertAvailable(): void
    {
        if (empty(((array) (Settings::get('features') ?? []))['aiAssistance'])) {
            throw new ApiError(403, 'FEATURE_DISABLED', 'AI assistance is switched off (Settings → Features).');
        }
        if (! self::$translator && ! env('ANTHROPIC_API_KEY')) {
            throw new ApiError(503, 'AI_NOT_CONFIGURED', 'No AI provider is configured. Set ANTHROPIC_API_KEY on the server.');
        }
    }

    /** Collects translatable strings with their path. */
    public static function extract(mixed $value, array $path = [], array &$out = []): array
    {
        if (is_string($value)) {
            if (preg_match('/\p{L}/u', $value) && trim($value) !== '') {
                $out[] = ['path' => $path, 'text' => $value];
            }
        } elseif (is_array($value) || is_object($value)) {
            foreach ((array) $value as $k => $v) {
                if (! is_string($k) || ! in_array($k, self::SKIP_KEYS, true)) {
                    self::extract($v, [...$path, $k], $out);
                }
            }
        }

        return $out;
    }

    private static function apply(mixed $value, array $items): mixed
    {
        $copy = json_decode(json_encode($value), true);
        foreach ($items as $it) {
            $node = &$copy;
            foreach (array_slice($it['path'], 0, -1) as $p) {
                $node = &$node[$p];
            }
            $node[end($it['path'])] = $it['text'];
            unset($node);
        }

        return $copy;
    }

    private static function claude(array $strings, string $from, string $to, string $context): array
    {
        $numbered = array_map(fn ($text, $id) => ['id' => $id, 'text' => $text], $strings, array_keys($strings));
        $res = Http::withHeaders(['x-api-key' => (string) env('ANTHROPIC_API_KEY'), 'anthropic-version' => '2023-06-01'])->timeout(600)->post('https://api.anthropic.com/v1/messages', [
            'model' => Ai::model(), 'max_tokens' => 64000,
            'output_config' => ['effort' => 'medium', 'format' => ['type' => 'json_schema', 'schema' => [
                'type' => 'object', 'additionalProperties' => false, 'required' => ['translations'],
                'properties' => ['translations' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer'], 'text' => ['type' => 'string']], 'required' => ['id', 'text'], 'additionalProperties' => false]]],
            ]]],
            'system' => 'You translate website content for Fermeditech, a Dutch supplier of medical oxygen equipment (concentrators, maintenance, rental, holiday oxygen delivery). '
                .'Translate from '.(self::LANG_NAME[$from] ?? $from).' to '.(self::LANG_NAME[$to] ?? $to).'. Keep the meaning exact: this is medical and safety information, so never add, soften or omit claims, numbers, units, warnings or conditions. '
                .'Keep HTML tags and attributes exactly as they are and translate only the text between them. Keep product names, brand names, model numbers, phone numbers and e-mail addresses unchanged. '
                .'Use the formal register for Dutch (u) and a clear, friendly tone. Return one translation for every id.',
            'messages' => [['role' => 'user', 'content' => "Context: {$context}\n\nStrings to translate (JSON):\n".json_encode($numbered, JSON_UNESCAPED_UNICODE)]],
        ]);
        if ($res->status() === 429) {
            throw new ApiError(429, 'AI_BUSY', 'The translation service is busy. Please try again in a minute.');
        }
        if (in_array($res->status(), [401, 403], true)) {
            throw new ApiError(503, 'AI_NOT_CONFIGURED', 'The AI provider rejected the configured credentials.');
        }
        if (! $res->successful()) {
            throw new ApiError(502, 'AI_ERROR', 'The translation service returned an error ('.$res->status().').');
        }
        $msg = $res->json();
        if (($msg['stop_reason'] ?? '') === 'refusal') {
            throw new ApiError(422, 'AI_REFUSED', 'The translation service declined this content. Please translate it manually.');
        }
        if (($msg['stop_reason'] ?? '') === 'max_tokens') {
            throw new ApiError(422, 'AI_TOO_LONG', 'The content is too long to translate in one go. Translate it in parts or manually.');
        }
        $parsed = json_decode(collect($msg['content'] ?? [])->firstWhere('type', 'text')['text'] ?? '{}', true);
        if (! is_array($parsed['translations'] ?? null)) {
            throw new ApiError(502, 'AI_BAD_OUTPUT', 'The translation could not be read. Please try again.');
        }
        $byId = collect($parsed['translations'])->mapWithKeys(fn ($t) => [(int) ($t['id'] ?? -1) => (string) ($t['text'] ?? '')]);
        foreach (array_keys($strings) as $i) {
            if (trim((string) $byId->get($i, '')) === '') {
                throw new ApiError(502, 'AI_INCOMPLETE', 'The translation was incomplete. Please try again.');
            }
        }

        return array_map(fn ($i) => $byId->get($i), array_keys($strings));
    }

    /** Translates every human-readable string in $content; returns the same structure (as arrays). */
    public static function translate(mixed $content, string $from, string $to, string $context): mixed
    {
        $items = self::extract($content);
        if (! $items) {
            return json_decode(json_encode($content), true);
        }
        try {
            $strings = array_column($items, 'text');
            $out = self::$translator ? (self::$translator)($strings, $from, $to, $context) : self::claude($strings, $from, $to, $context);
        } catch (ApiError $e) {
            throw $e;
        } catch (Throwable) {
            throw new ApiError(502, 'AI_ERROR', 'The translation service returned an error (network).');
        }

        return self::apply($content, array_map(fn ($it, $n) => ['path' => $it['path'], 'text' => $out[$n]], $items, array_keys($items)));
    }
}

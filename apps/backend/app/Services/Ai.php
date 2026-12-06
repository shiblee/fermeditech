<?php

namespace App\Services;

use App\Exceptions\ApiError;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Claude helper for structured (JSON) answers (modules/ai/client.ts). Only facts the reader may see are sent;
 * people appear only as a reference and city. Off unless the aiAssistance feature is on and ANTHROPIC_API_KEY is set.
 */
final class Ai
{
    private const PREAMBLE = 'You work for Fermeditech, a Dutch supplier of medical oxygen equipment (concentrators, rental, maintenance, holiday oxygen). '
        .'You only use the facts given to you; when the facts do not answer something, say so plainly instead of guessing. '
        .'Never invent people, dates, numbers or causes. Customers are identified only by a reference such as CUS-2026-000042; never speculate about who they are. '
        .'Write in clear, plain language for busy professionals. ';

    /** Tests replace the responder: fn (string $task, string $prompt) => array. */
    public static ?\Closure $responder = null;

    public static function model(): string
    {
        return (string) (env('AI_MODEL') ?: 'claude-opus-5-5');
    }

    private static function key(): string
    {
        return (string) env('ANTHROPIC_API_KEY', '');
    }

    public static function enabled(): bool
    {
        $features = (array) (Settings::get('features') ?? []);

        return ! empty($features['aiAssistance']) && (self::$responder !== null || self::key() !== '');
    }

    public static function assertEnabled(): void
    {
        $features = (array) (Settings::get('features') ?? []);
        if (empty($features['aiAssistance'])) {
            throw new ApiError(403, 'FEATURE_DISABLED', 'AI assistance is switched off (Settings → Features).');
        }
        if (! self::$responder && self::key() === '') {
            throw new ApiError(503, 'AI_NOT_CONFIGURED', 'No AI provider is configured. Set ANTHROPIC_API_KEY on the server.');
        }
    }

    /** @param callable(array): bool $valid checks the parsed answer */
    public static function json(string $task, string $system, string $prompt, array $schema, callable $valid, string $effort = 'low', int $maxTokens = 4000): array
    {
        try {
            if (self::$responder) {
                $raw = (self::$responder)($task, $prompt);
            } else {
                $res = Http::withHeaders(['x-api-key' => self::key(), 'anthropic-version' => '2023-06-01'])->timeout(180)->post('https://api.anthropic.com/v1/messages', [
                    'model' => self::model(), 'max_tokens' => $maxTokens,
                    'output_config' => ['effort' => $effort, 'format' => ['type' => 'json_schema', 'schema' => $schema]],
                    'system' => self::PREAMBLE.$system,
                    'messages' => [['role' => 'user', 'content' => $prompt]],
                ]);
                if ($res->status() === 429) {
                    throw new ApiError(429, 'AI_BUSY', 'The AI assistant is busy. Please try again in a minute.');
                }
                if (in_array($res->status(), [401, 403], true)) {
                    throw new ApiError(503, 'AI_NOT_CONFIGURED', 'The AI provider rejected the configured credentials.');
                }
                if (! $res->successful()) {
                    throw new ApiError(502, 'AI_ERROR', 'The AI assistant returned an error ('.$res->status().').');
                }
                $msg = $res->json();
                if (($msg['stop_reason'] ?? '') === 'refusal') {
                    throw new ApiError(422, 'AI_REFUSED', 'The AI assistant declined this request.');
                }
                if (($msg['stop_reason'] ?? '') === 'max_tokens') {
                    throw new ApiError(422, 'AI_TOO_LONG', 'The answer was too long. Please ask a narrower question.');
                }
                $text = collect($msg['content'] ?? [])->firstWhere('type', 'text')['text'] ?? '{}';
                $raw = json_decode($text, true, 512, JSON_THROW_ON_ERROR);
            }
        } catch (ApiError $e) {
            throw $e;
        } catch (\JsonException) {
            throw new ApiError(502, 'AI_BAD_OUTPUT', 'The AI answer could not be read. Please try again.');
        } catch (Throwable) {
            throw new ApiError(502, 'AI_ERROR', 'The AI assistant returned an error (network).');
        }
        if (! is_array($raw) || ! $valid($raw)) {
            throw new ApiError(502, 'AI_BAD_OUTPUT', 'The AI answer could not be read. Please try again.');
        }

        return $raw;
    }
}

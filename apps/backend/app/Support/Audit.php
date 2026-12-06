<?php

namespace App\Support;

use App\Models\AuditLog;
use Illuminate\Http\Request;

/** Audit trail: who did what. Keys that look like secrets are redacted. */
final class Audit
{
    private const REDACT = '/password|secret|token|hash|smtp_pass|apikey|api_key/i';

    private static function redact(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }
        $out = [];
        foreach ($value as $k => $v) {
            $out[$k] = is_string($k) && preg_match(self::REDACT, $k) ? '[redacted]' : self::redact($v);
        }

        return $out;
    }

    public static function log(Request $request, string $action, string $entityType, string $entityId, mixed $changes = null): void
    {
        AuditLog::create([
            'actor_id' => AuthContext::of($request)?->user->id,
            'action' => $action,
            'entity_type' => $entityType,
            'entity_id' => $entityId,
            'changes' => $changes === null ? null : self::redact($changes),
            'ip' => $request->ip(),
            'user_agent' => mb_substr((string) $request->userAgent(), 0, 300) ?: null,
        ]);
    }
}

<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\EmailLog;
use App\Models\EmailTemplate;
use App\Models\EmailTemplateTranslation;
use App\Models\Model;
use App\Services\Mail;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\AuthContext;
use App\Support\Http;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;

/** Admin: e-mail delivery log and the template editor (modules/email/routes.ts). Message bodies are never stored. */
class EmailController extends Controller
{
    private const GROUP = ['auth' => 'Accounts', 'inquiry' => 'Inquiries', 'service' => 'Service', 'holiday' => 'Holiday oxygen', 'customer' => 'Customer portal'];

    public function logs(Request $request): JsonResponse
    {
        $p = Http::pagination($request);
        $f = $request->validate(['status' => ['sometimes', Rule::in(['QUEUED', 'SENDING', 'SENT', 'FAILED', 'SKIPPED'])]]);
        $where = fn ($q) => $q->when(! empty($f['status']), fn ($w) => $w->where('status', $f['status']))
            ->when($p['q'], fn ($w) => $w->where(fn ($x) => $x->where('recipient', 'like', "%{$p['q']}%")->orWhere('template_key', 'like', "%{$p['q']}%")->orWhere('subject', 'like', "%{$p['q']}%")));
        $total = $where(EmailLog::query())->count();
        $items = $where(EmailLog::query());
        Http::sort($items, $p['sort'], ['recipient' => 'recipient', 'subject' => "COALESCE(NULLIF(subject, ''), template_key)", 'status' => 'status', 'created' => 'created_at']);
        $items = $items->orderByDesc('created_at')->skip(($p['page'] - 1) * $p['pageSize'])->take($p['pageSize'])->get();
        $counts = EmailLog::selectRaw('status, count(*) n')->groupBy('status')->pluck('n', 'status')->map(fn ($n) => (int) $n);

        return response()->json(array_merge(Http::paged($items->map(fn ($e) => $e->toApi(['payload']))->all(), $total, $p['page'], $p['pageSize']), [
            'counts' => (object) $counts->all(), 'transport' => config('fermeditech.smtp_url') ? 'smtp' : 'outbox',
        ]));
    }

    public function retry(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $row = EmailLog::find($id) ?? throw ApiError::notFound('E-mail');
        // Template variables are deleted after the final failure, so only queued messages can be pushed again.
        if ($row->status !== 'QUEUED') {
            throw ApiError::conflict($row->status === 'FAILED' ? 'This e-mail failed permanently. Trigger the action again (for example, resend the invitation).' : 'Only queued e-mails can be retried');
        }
        $row->forceFill(['next_attempt_at' => now()])->save();
        Mail::processQueue();
        Audit::log($request, 'email.retry', 'email_log', $id);

        return response()->json(['ok' => true]);
    }

    private static function sample(string $v): string
    {
        return [
            'name' => 'Jan de Vries', 'code' => '482913', 'minutes' => '10', 'reference' => 'SRV-2026-000123', 'actionUrl' => config('fermeditech.web_origin').'/admin/reset-password?token=voorbeeld',
            'note' => 'Voorbeeldnotitie van Fermeditech.', 'period' => '1 – 14 juli 2027', 'destination' => 'Nice, Frankrijk', 'when' => 'dinsdag 12 januari 2027, 10:00–12:00',
            'statusLabel' => 'Ingepland', 'newEmail' => 'nieuw@voorbeeld.nl',
        ][$v] ?? "[{$v}]";
    }

    public function templates(): JsonResponse
    {
        $overrides = EmailTemplateTranslation::with('template')->get();
        $items = [];
        foreach (Mail::templates() as $key => $def) {
            $customised = [];
            foreach (['nl', 'en'] as $l) {
                $o = $overrides->first(fn ($x) => $x->template->key === $key && $x->locale === $l);
                $customised[$l] = $o ? Model::iso($o->updated_at) : null;
            }
            $items[] = ['key' => $key, 'group' => self::GROUP[explode('.', $key)[0]] ?? 'Other', 'variables' => $def['variables'], 'subject' => $def['nl']['subject'], 'customised' => $customised];
        }

        return response()->json(['items' => $items]);
    }

    public function template(string $key): JsonResponse
    {
        $def = Mail::templates()[$key] ?? throw ApiError::notFound('Template');
        $overrides = EmailTemplateTranslation::whereHas('template', fn ($q) => $q->where('key', $key))->get();
        $locales = [];
        foreach (['nl', 'en'] as $l) {
            $o = $overrides->firstWhere('locale', $l);
            $locales[$l] = ['default' => ['subject' => $def[$l]['subject'], 'body' => $def[$l]['body']], 'current' => $o ? ['subject' => $o->subject, 'body' => $o->body_text] : null, 'updatedAt' => Model::iso($o?->updated_at)];
        }

        return response()->json(['key' => $key, 'variables' => $def['variables'], 'hasAction' => ! empty($def['nl']['action']), 'locales' => $locales]);
    }

    private static function checkPlaceholders(string $key, string $text): void
    {
        $allowed = Mail::templates()[$key]['variables'];
        preg_match_all('/\{\{\s*(\w+)\s*\}\}/', $text, $m);
        $unknown = array_values(array_unique(array_diff($m[1], $allowed)));
        if ($unknown) {
            throw ApiError::badRequest('Unknown placeholder(s): '.implode(', ', array_map(fn ($v) => '{{'.$v.'}}', $unknown)).'. Available: '.implode(', ', array_map(fn ($v) => '{{'.$v.'}}', $allowed)));
        }
        if (preg_match('/<\s*script/i', $text)) {
            throw ApiError::badRequest('Scripts are not allowed');
        }
    }

    public function updateTemplate(Request $request, string $key, string $locale): JsonResponse
    {
        $locale = $locale === 'en' ? 'en' : 'nl';
        $def = Mail::templates()[$key] ?? throw ApiError::notFound('Template');
        $b = $request->validate(['subject' => ['required', 'string', 'max:200'], 'body' => ['required', 'string', 'max:10000']]);
        $b = array_map('trim', $b);
        self::checkPlaceholders($key, "{$b['subject']}\n{$b['body']}");
        $template = EmailTemplate::firstOrCreate(['key' => $key], ['variables' => $def['variables']]);
        $row = EmailTemplateTranslation::where('template_id', $template->id)->where('locale', $locale)->first();
        $data = ['subject' => $b['subject'], 'body_text' => $b['body'], 'body_html' => '', 'updated_by' => Actor::id($request)];
        $row ? EmailTemplateTranslation::where('template_id', $template->id)->where('locale', $locale)->update($data + ['updated_at' => now()])
            : EmailTemplateTranslation::create($data + ['template_id' => $template->id, 'locale' => $locale]);
        Audit::log($request, 'email_template.update', 'email_template', $template->id, ['key' => $key, 'locale' => $locale]);

        return response()->json(['ok' => true]);
    }

    public function resetTemplate(Request $request, string $key, string $locale): Response
    {
        EmailTemplateTranslation::where('locale', $locale === 'en' ? 'en' : 'nl')->whereHas('template', fn ($q) => $q->where('key', $key))->delete();
        Audit::log($request, 'email_template.reset', 'email_template', $key, ['locale' => $locale]);

        return response()->noContent();
    }

    /** Preview (optionally of unsaved text) with sample values, or send it as a test to the signed-in admin. */
    public function preview(Request $request, string $key, string $locale): JsonResponse
    {
        $locale = $locale === 'en' ? 'en' : 'nl';
        $def = Mail::templates()[$key] ?? throw ApiError::notFound('Template');
        $b = $request->validate(['subject' => ['sometimes', 'nullable', 'string', 'max:200'], 'body' => ['sometimes', 'nullable', 'string', 'max:10000'], 'sendTest' => ['sometimes', 'boolean']]);
        $subject = trim((string) ($b['subject'] ?? ''));
        $body = trim((string) ($b['body'] ?? ''));
        $draft = $subject !== '' && $body !== '' ? ['subject' => $subject, 'bodyText' => $body] : null;
        if ($draft) {
            self::checkPlaceholders($key, "{$subject}\n{$body}");
        }
        $vars = [];
        foreach ($def['variables'] as $v) {
            $vars[$v] = self::sample($v);
        }
        $rendered = Mail::render($key, $locale, $vars, $draft);
        if ($b['sendTest'] ?? false) {
            if ($draft) {
                throw ApiError::badRequest('Save the template before sending a test');
            }
            Mail::queue(AuthContext::of($request)->user->email, $key, $locale, $vars, 'test');
        }

        return response()->json($rendered);
    }
}

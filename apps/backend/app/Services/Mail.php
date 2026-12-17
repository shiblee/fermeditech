<?php

namespace App\Services;

use App\Models\EmailLog;
use App\Models\EmailTemplateTranslation;
use App\Support\Crypto;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\Mailer\Transport;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;
use Throwable;

/**
 * Transactional e-mail (core/mail.ts): queued in email_logs, delivered with retries and exponential back-off;
 * idempotency keys stop duplicate sends. SMTP when SMTP_URL is set, otherwise .eml files in
 * STORAGE_DIR/mail-outbox. Texts: resources/data/email-templates.json, or the admin-edited version.
 */
final class Mail
{
    private const MAX_RETRIES = 5;

    /** Test-only outbox (APP_ENV=testing). */
    public static array $memoryOutbox = [];

    private static ?array $templates = null;

    public static function templates(): array
    {
        return self::$templates ??= json_decode(file_get_contents(resource_path('data/email-templates.json')), true, 512, JSON_THROW_ON_ERROR);
    }

    /** @param array<string,string> $vars */
    /**
     * @param  bool  $immediate  Send during this request (one-time codes the person is waiting for). On failure the
     *                           e-mail stays queued for the scheduler, without counting as a failed attempt.
     */
    public static function queue(string $to, string $templateKey, string $locale, array $vars, ?string $relatedType = null, ?string $relatedId = null, ?string $idempotencyKey = null, bool $immediate = false): void
    {
        if (! isset(self::templates()[$templateKey])) {
            throw new \RuntimeException("Unknown e-mail template {$templateKey}");
        }
        $key = $idempotencyKey ?? "{$templateKey}:".Crypto::randomToken(12);
        $row = null;
        if (! EmailLog::where('idempotency_key', $key)->exists()) {
            $row = EmailLog::create([
                'idempotency_key' => $key, 'recipient' => mb_strtolower($to), 'template_key' => $templateKey, 'locale' => $locale === 'en' ? 'en' : 'nl',
                'related_type' => $relatedType, 'related_id' => $relatedId, 'payload' => (object) $vars, 'next_attempt_at' => now(),
                'status' => 'QUEUED', 'retry_count' => 0,
            ]);
        }
        if (! config('fermeditech.mail_send_after_response')) {
            return;
        }
        if ($immediate && $row) {
            self::sendNow($row);
        }
        app()->terminating(function () {
            try {
                self::processQueue();
            } catch (Throwable $e) {
                Log::warning('Sending queued e-mail after the response failed: '.$e->getMessage());
            }
        });
    }

    /** Delivers one queued e-mail now. A failure leaves it queued for the scheduler and is logged. */
    private static function sendNow(EmailLog $row): void
    {
        if (! EmailLog::whereKey($row->id)->where('status', 'QUEUED')->update(['status' => 'SENDING'])) {
            return;
        }
        try {
            $vars = (array) ($row->payload ?? []);
            $rendered = self::render($row->template_key, $row->locale, $vars);
            $id = self::deliver($row->recipient, $row->template_key, $vars, $rendered);
            $row->forceFill(['status' => 'SENT', 'sent_at' => now(), 'provider_message_id' => $id, 'subject' => $rendered['subject'], 'payload' => null, 'failure_reason' => null])->save();
        } catch (Throwable $e) {
            EmailLog::whereKey($row->id)->update(['status' => 'QUEUED', 'failure_reason' => mb_substr($e->getMessage(), 0, 500)]);
            Log::warning("Immediate e-mail {$row->template_key} failed, left for the queue: ".$e->getMessage());
        }
    }

    private static function fill(string $tpl, array $vars, callable $esc): string
    {
        return preg_replace_callback('/\{\{\s*(\w+)\s*\}\}/', fn ($m) => $esc((string) ($vars[$m[1]] ?? '')), $tpl);
    }

    private static function e(string $s): string
    {
        return htmlspecialchars($s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }

    /** @return array{subject: string, text: string, html: string} */
    public static function render(string $templateKey, string $locale, array $vars, ?array $draft = null): array
    {
        $def = self::templates()[$templateKey] ?? throw new \RuntimeException("Unknown e-mail template {$templateKey}");
        $lang = $locale === 'en' ? 'en' : 'nl';
        $override = $draft ? ['subject' => $draft['subject'], 'body_text' => $draft['bodyText'], 'body_html' => ''] : EmailTemplateTranslation::where('locale', $lang)
            ->whereHas('template', fn ($q) => $q->where('key', $templateKey))->first()?->only(['subject', 'body_text', 'body_html']);
        $contact = (array) (Settings::get('business.contact') ?? []);
        $company = Settings::COMPANY['name'];
        $t = $def[$lang];
        $subject = self::fill($override['subject'] ?? $t['subject'], $vars, fn ($s) => $s);
        $bodyText = $override['body_text'] ?? $t['body'];
        $action = ! empty($t['action']) && ! empty($vars['actionUrl']) ? ['label' => $t['action'], 'url' => $vars['actionUrl']] : null;

        $footer = $lang === 'nl'
            ? "{$company} · Klantenservice ".($contact['customerServicePhone'] ?? '').' · 24/7 storingsdienst '.($contact['emergencyPhone'] ?? '')
            : "{$company} · Customer service ".($contact['customerServicePhone'] ?? '').' · 24/7 breakdown service '.($contact['emergencyPhone'] ?? '');
        $text = implode("\n\n", array_filter([self::fill($bodyText, $vars, fn ($s) => $s), $action ? "{$action['label']}: {$action['url']}" : '', "—\n{$footer}"]));

        // Template text is escaped as well as the variables: templates are editable by admins.
        $paragraphs = implode('', array_map(
            fn ($p) => '<p style="margin:0 0 16px">'.str_replace("\n", '<br>', $p).'</p>',
            preg_split('/\n{2,}/', self::fill(self::e($bodyText), $vars, [self::class, 'e'])),
        ));
        $primary = Settings::BRANDING['primary'];
        $navy = Settings::BRANDING['navy'];
        $button = $action
            ? '<p style="margin:24px 0"><a href="'.self::e($action['url']).'" style="background:'.$primary.';color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;display:inline-block">'.self::e($action['label']).'</a></p><p style="margin:0 0 16px;font-size:13px;color:#4b5563">'.($lang === 'nl' ? 'Werkt de knop niet? Kopieer deze link:' : 'Button not working? Copy this link:').'<br><span style="word-break:break-all">'.self::e($action['url']).'</span></p>'
            : '';
        $html = ! empty($override['body_html'])
            ? self::fill($override['body_html'], $vars, [self::class, 'e'])
            : '<!doctype html><html lang="'.$lang.'"><body style="margin:0;background:#f3f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937;line-height:1.55">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:'.$navy.';padding:18px 28px;color:#ffffff;font-size:20px;font-weight:700">'.self::e($company).'</td></tr>
<tr><td style="padding:28px">'.$paragraphs.$button.'</td></tr>
<tr><td style="padding:16px 28px;background:#f8fafc;font-size:12px;color:#4b5563">'.self::e($footer).'</td></tr>
</table></td></tr></table></body></html>';

        return ['subject' => $subject, 'text' => $text, 'html' => $html];
    }

    private static function deliver(string $to, string $templateKey, array $vars, array $m): string
    {
        if (app()->environment('testing')) {
            self::$memoryOutbox[] = array_merge(['to' => $to, 'templateKey' => $templateKey, 'vars' => $vars], $m);

            return 'memory-'.count(self::$memoryOutbox);
        }
        $email = (new Email)->from(Address::create((string) config('fermeditech.mail_from')))->to($to)->subject($m['subject'])->text($m['text'])->html($m['html']);
        if ($dsn = (string) config('fermeditech.smtp_url')) {
            $sent = Transport::fromDsn($dsn)->send($email);

            return (string) $sent?->getMessageId();
        }
        // Development outbox: open the .eml file in any mail client.
        $dir = rtrim((string) config('fermeditech.storage_dir'), '/').'/mail-outbox';
        if (! is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        $file = str_replace([':', '.'], '-', now()->utc()->format('Y-m-d\TH:i:s.v\Z'))."-{$templateKey}.eml";
        file_put_contents("{$dir}/{$file}", $email->toString());

        return "outbox:{$file}";
    }

    /** Delivers due e-mails. Rows are claimed atomically, so several workers never send one twice. */
    public static function processQueue(int $limit = 20): int
    {
        $sent = 0;
        $due = EmailLog::where('status', 'QUEUED')->where(fn ($w) => $w->whereNull('next_attempt_at')->orWhere('next_attempt_at', '<=', now()))
            ->orderBy('created_at')->limit($limit)->get();
        foreach ($due as $row) {
            // Claim: only one worker moves QUEUED → SENDING.
            if (! EmailLog::whereKey($row->id)->where('status', 'QUEUED')->update(['status' => 'SENDING'])) {
                continue;
            }
            try {
                $vars = (array) ($row->payload ?? []);
                $rendered = self::render($row->template_key, $row->locale, $vars);
                $id = self::deliver($row->recipient, $row->template_key, $vars, $rendered);
                $row->forceFill(['status' => 'SENT', 'sent_at' => now(), 'provider_message_id' => $id, 'subject' => $rendered['subject'], 'payload' => null, 'failure_reason' => null])->save();
                $sent++;
            } catch (Throwable $e) {
                $retries = $row->retry_count + 1;
                $giveUp = $retries >= self::MAX_RETRIES;
                $row->forceFill(array_merge([
                    'status' => $giveUp ? 'FAILED' : 'QUEUED', 'retry_count' => $retries, 'failure_reason' => mb_substr((string) $e->getMessage(), 0, 500),
                    'next_attempt_at' => $giveUp ? null : now()->addMinutes(2 ** $retries),
                ], $giveUp ? ['payload' => null] : []))->save();
            }
        }

        return $sent;
    }
}

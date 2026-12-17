<?php

namespace App\Services;

use App\Models\EmailLog;
use App\Models\EmailTemplateTranslation;
use App\Support\Crypto;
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
     * Queues an e-mail and starts sending it at once in a background process, so neither the page nor the e-mail
     * waits: the mail server on the live host takes about 7 seconds to accept a message, and the host stops a web
     * request as soon as its response is sent. When no background process can be started, the e-mail is sent
     * during this request instead. The scheduler (every minute) picks up anything left over, with retries.
     *
     * @param  bool  $immediate  Kept for callers that marked time-critical e-mails; every e-mail is now sent at once.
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
        if ($row && ! self::startWorker()) {
            self::sendNow($row);
        }
    }

    private static bool $workerStarted = false;

    /** Starts `php artisan mail:send-queued` detached from this request (once per request). False when that is not possible. */
    private static function startWorker(): bool
    {
        if (self::$workerStarted) {
            return true;
        }
        $php = self::cliPhp();
        if ($php === null || ! function_exists('exec') || DIRECTORY_SEPARATOR !== '/') {
            return false;
        }
        try {
            // setsid: its own session, so the web server cannot stop it together with the request.
            $detach = is_executable('/usr/bin/setsid') ? '/usr/bin/setsid ' : '';
            exec(sprintf('%snohup %s %s mail:send-queued >> %s 2>&1 < /dev/null &', $detach, escapeshellarg($php), escapeshellarg(base_path('artisan')), escapeshellarg(storage_path('logs/mail-worker.log'))), $out, $code);
        } catch (Throwable $e) {
            Log::warning('Could not start the e-mail worker: '.$e->getMessage());

            return false;
        }
        if ($code !== 0) {
            Log::warning("Could not start the e-mail worker (exit code {$code})");

            return false;
        }

        return self::$workerStarted = true;
    }

    /**
     * The command-line PHP of the same version as this one: MAIL_WORKER_PHP, or the CloudLinux / cPanel binary for
     * this PHP version, or the `php` next to the web server's PHP. (On the live host the plain `php` is an older
     * version that cannot run the site.)
     */
    private static function cliPhp(): ?string
    {
        $configured = (string) config('fermeditech.mail_worker_php');
        if ($configured !== '') {
            return is_executable($configured) ? $configured : null;
        }
        if (PHP_SAPI === 'cli') {
            return PHP_BINARY;
        }
        $v = PHP_MAJOR_VERSION.PHP_MINOR_VERSION;
        foreach (["/opt/alt/php{$v}/usr/bin/php", "/opt/cpanel/ea-php{$v}/root/usr/bin/php", PHP_BINARY !== '' ? dirname(PHP_BINARY).'/php' : ''] as $candidate) {
            if ($candidate !== '' && is_executable($candidate)) {
                return $candidate;
            }
        }

        return null;
    }

    /** Delivers one queued e-mail now. A failure leaves it queued for the scheduler and is logged. */
    private static function sendNow(EmailLog $row): void
    {
        if (! EmailLog::whereKey($row->id)->where('status', 'QUEUED')->update(['status' => 'SENDING', 'next_attempt_at' => now()])) {
            return;
        }
        try {
            $vars = (array) ($row->payload ?? []);
            $rendered = self::render($row->template_key, $row->locale, $vars);
            $id = self::deliver($row->recipient, $row->template_key, $vars, $rendered);
            $row->forceFill(['status' => 'SENT', 'sent_at' => now(), 'provider_message_id' => $id, 'subject' => $rendered['subject'], 'payload' => null, 'failure_reason' => null])->save();
        } catch (Throwable $e) {
            EmailLog::whereKey($row->id)->update(['status' => 'QUEUED', 'failure_reason' => mb_substr($e->getMessage(), 0, 500)]);
            Log::warning("E-mail {$row->template_key} failed, left for the queue: ".$e->getMessage());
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
        $t = $def[$lang];
        $staff = ($def['audience'] ?? 'customer') === 'staff';
        $nl = $lang === 'nl';
        $plain = fn (string $tpl) => trim(self::fill($tpl, $vars, fn ($s) => $s));
        $html = fn (string $tpl) => trim(str_replace("\n", '<br>', self::fill(self::e($tpl), $vars, fn ($s) => self::e($s))));
        // A value counts as given unless it is empty or the "-" placeholder used for a missing order number or branch.
        $given = fn (string $tpl) => ! in_array($plain($tpl), ['', '-', '—'], true);

        $subject = self::fill($override['subject'] ?? $t['subject'], $vars, fn ($s) => $s);
        $bodyText = $override['body_text'] ?? $t['body'];
        $paragraphs = array_values(array_filter(preg_split('/\n{2,}/', $bodyText), fn ($x) => $plain($x) !== ''));
        $closing = array_values(array_filter(preg_split('/\n{2,}/', (string) ($t['closing'] ?? '')), fn ($x) => $plain($x) !== ''));
        $details = array_values(array_filter($t['details'] ?? [], fn ($d) => $given($d[1])));
        $note = isset($t['note']) && $given($t['note'][1]) ? $t['note'] : null;
        $steps = $t['steps'] ?? [];
        $code = isset($t['code']) ? $plain($t['code']) : '';
        $status = isset($t['status']) && $given($t['status']) ? $t['status'] : '';
        $action = ! empty($t['action']) && ! empty($vars['actionUrl']) ? ['label' => $t['action'], 'url' => (string) $vars['actionUrl']] : null;
        $stepsTitle = $code !== '' || str_contains($templateKey, 'password_reset') || str_contains($templateKey, 'email_change')
            ? ($nl ? 'Goed om te weten' : 'Good to know') : ($nl ? 'Zo gaat het verder' : 'What happens next');

        $group = explode('.', $templateKey)[0];
        $category = $staff ? ($nl ? 'Melding voor Fermeditech' : 'Fermeditech notification') : match ($group) {
            'service' => $nl ? 'Service en reparatie' : 'Service & repair',
            'holiday' => $nl ? 'Vakantiezuurstof' : 'Holiday oxygen',
            'inquiry' => $nl ? 'Contact' : 'Contact',
            'customer' => $nl ? 'Klantenportaal' : 'Customer portal',
            default => $nl ? 'Uw account' : 'Your account',
        };
        $holiday = $group === 'holiday';
        $phone = (string) ($holiday ? ($contact['holidayPhone'] ?? '') : ($contact['customerServicePhone'] ?? ''));
        $mail = (string) ($holiday ? ($contact['holidayEmail'] ?? '') : ($contact['customerServiceEmail'] ?? ''));
        $emergency = (string) ($contact['emergencyPhone'] ?? '');
        $hours = trim((string) (Settings::texts($lang, 'nl')['openingHours'] ?? ''));
        $tel = fn (string $n) => '<a href="tel:'.self::e(preg_replace('/[^\d+]/', '', $n)).'" style="color:inherit;text-decoration:none;white-space:nowrap">'.self::e($n).'</a>';
        $help = [];
        if (! $staff) {
            if ($phone !== '') {
                $help[] = [$holiday ? ($nl ? 'Vakantieservice' : 'Holiday service') : ($nl ? 'Klantenservice' : 'Customer service'), $tel($phone)];
            }
            if ($mail !== '') {
                $help[] = [$nl ? 'E-mail' : 'E-mail', '<a href="mailto:'.self::e($mail).'" style="color:inherit">'.self::e($mail).'</a>'];
            }
            if ($hours !== '') {
                $help[] = [$nl ? 'Bereikbaar' : 'Opening hours', self::e($hours)];
            }
        }
        $emergencyHtml = ! $staff && $emergency !== '' && in_array($group, ['service', 'inquiry', 'customer', 'holiday'], true)
            ? ($nl ? 'Storing aan uw zuurstofapparatuur? Bel 24/7 de storingsdienst: ' : 'Oxygen equipment not working? Call the 24/7 breakdown service: ').'<strong>'.$tel($emergency).'</strong>'
            : '';
        $footerNote = $staff
            ? ($nl ? 'Automatische melding van de Fermeditech-website.' : 'Automatic notification from the Fermeditech website.')
            : ($nl ? 'U ontvangt deze e-mail over uw aanvraag of account bij Fermeditech. Beantwoorden kan: uw reactie komt direct bij ons team.'
                : 'You receive this e-mail about your request or account with Fermeditech. You can reply: your reply goes straight to our team.');

        // Plain-text version: the same content, in reading order.
        $lines = [mb_strtoupper($plain($t['heading'] ?? $subject))];
        foreach ($paragraphs as $x) {
            $lines[] = $plain($x);
        }
        if ($code !== '') {
            $lines[] = ($nl ? 'Uw code: ' : 'Your code: ').$code;
        }
        if ($details) {
            $lines[] = implode("\n", array_map(fn ($d) => $d[0].': '.$plain($d[1]), $details));
        }
        if ($note) {
            $lines[] = $note[0].":\n".$plain($note[1]);
        }
        foreach ($closing as $x) {
            $lines[] = $plain($x);
        }
        if ($action) {
            $lines[] = "{$action['label']}: {$action['url']}";
        }
        if ($steps) {
            $lines[] = $stepsTitle.":\n".implode("\n", array_map(fn ($i, $x) => ($i + 1).'. '.$plain($x), array_keys($steps), $steps));
        }
        if ($help) {
            $lines[] = ($nl ? 'Hulp nodig? ' : 'Need help? ').implode(' · ', array_filter([$phone, $mail, $hours]));
        }
        if ($emergencyHtml !== '') {
            $lines[] = ($nl ? 'Storingsdienst 24/7: ' : '24/7 breakdown service: ').$emergency;
        }
        $addr = Settings::COMPANY['address'];
        $lines[] = "—\n".Settings::COMPANY['legalName'].' · '.$addr['street'].', '.$addr['postalCode'].' '.$addr['city'].' · '.config('fermeditech.web_origin');
        $text = implode("\n\n", array_filter($lines, fn ($x) => $x !== ''));

        $out = ! empty($override['body_html'])
            ? self::fill($override['body_html'], $vars, [self::class, 'e'])
            : MailLayout::html([
                'lang' => $lang, 'category' => self::e($category), 'preheader' => $html($t['preheader'] ?? ''), 'heading' => $html($t['heading'] ?? $subject),
                'status' => $status !== '' ? $html($status) : '', 'paragraphs' => array_map($html, $paragraphs), 'closing' => array_map($html, $closing), 'code' => self::e($code),
                'details' => array_map(fn ($d) => [self::e($d[0]), self::linkify($html($d[1]))], $details), 'note' => $note ? [self::e($note[0]), $html($note[1])] : null,
                'stepsTitle' => self::e($stepsTitle), 'steps' => array_map($html, $steps), 'action' => $action ? [self::e($action['label']), self::e($action['url'])] : null,
                'help' => $help, 'emergency' => $emergencyHtml, 'footerNote' => self::e($footerNote),
            ]);

        return ['subject' => $subject, 'text' => $text, 'html' => $out];
    }

    /** Web and e-mail addresses in a detail value become links (the value is already escaped). */
    private static function linkify(string $v): string
    {
        if (preg_match('#^https?://\S+$#', html_entity_decode($v))) {
            return '<a href="'.$v.'" style="color:#1e7395;word-break:break-all">'.$v.'</a>';
        }
        if (filter_var(html_entity_decode($v), FILTER_VALIDATE_EMAIL)) {
            return '<a href="mailto:'.$v.'" style="color:#1e7395">'.$v.'</a>';
        }

        return $v;
    }

    /** Replies go to a person: customer service (or the holiday desk), or for staff notices the customer who wrote. */
    private static function replyTo(string $templateKey, array $vars): string
    {
        $contact = (array) (Settings::get('business.contact') ?? []);
        if ((self::templates()[$templateKey]['audience'] ?? 'customer') === 'staff') {
            return filter_var($vars['email'] ?? '', FILTER_VALIDATE_EMAIL) ? (string) $vars['email'] : '';
        }

        return (string) (str_starts_with($templateKey, 'holiday.') ? ($contact['holidayEmail'] ?? '') : ($contact['customerServiceEmail'] ?? ''));
    }

    private static function deliver(string $to, string $templateKey, array $vars, array $m): string
    {
        if (app()->environment('testing')) {
            self::$memoryOutbox[] = array_merge(['to' => $to, 'templateKey' => $templateKey, 'vars' => $vars], $m);

            return 'memory-'.count(self::$memoryOutbox);
        }
        $email = (new Email)->from(Address::create((string) config('fermeditech.mail_from')))->to($to)->subject($m['subject'])->text($m['text'])->html($m['html']);
        if (($reply = self::replyTo($templateKey, $vars)) !== '' && filter_var($reply, FILTER_VALIDATE_EMAIL)) {
            $email->replyTo($reply);
        }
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
        // A worker that died while sending leaves its e-mail SENDING: after 10 minutes it is queued again.
        EmailLog::where('status', 'SENDING')->where('next_attempt_at', '<', now()->subMinutes(10))->update(['status' => 'QUEUED']);
        $due = EmailLog::where('status', 'QUEUED')->where(fn ($w) => $w->whereNull('next_attempt_at')->orWhere('next_attempt_at', '<=', now()))
            ->orderBy('created_at')->limit($limit)->get();
        foreach ($due as $row) {
            // Claim: only one worker moves QUEUED → SENDING.
            if (! EmailLog::whereKey($row->id)->where('status', 'QUEUED')->update(['status' => 'SENDING', 'next_attempt_at' => now()])) {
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

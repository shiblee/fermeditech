<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\AuthToken;
use App\Models\EmailLog;
use App\Models\HolidayRequest;
use App\Models\Inquiry;
use App\Models\InquiryNote;
use App\Models\RetentionPolicy;
use App\Models\Session;
use Carbon\CarbonInterface;

/** Retention (GDPR art. 5(1)(e)): personal data is kept no longer than needed (modules/retention/service.ts). */
final class Retention
{
    public const POLICIES = [
        ['entity' => 'inquiries', 'label' => 'Closed inquiries', 'retainDays' => 730, 'action' => 'ANONYMIZE', 'minDays' => 30, 'legalBasis' => 'Legitimate interest (customer service follow-up)', 'description' => "Message, subject, form details and the sender's name, e-mail, phone and address of inquiries closed, resolved or converted longer ago than the period are removed. The reference and type remain for statistics."],
        ['entity' => 'spam_inquiries', 'label' => 'Spam inquiries', 'retainDays' => 30, 'action' => 'DELETE', 'minDays' => 1, 'legalBasis' => 'None needed after spam review', 'description' => 'Inquiries marked as spam are deleted.'],
        ['entity' => 'holiday_health_data', 'label' => 'Holiday oxygen health details', 'retainDays' => 365, 'action' => 'ANONYMIZE', 'minDays' => 30, 'legalBasis' => 'Explicit consent (art. 9(2)(a)) for the trip only', 'description' => 'Equipment needs, prescribed flow, stay address and notes are removed this long after the return date. The request itself remains for accounting.'],
        ['entity' => 'email_logs', 'label' => 'E-mail delivery log', 'retainDays' => 365, 'action' => 'DELETE', 'minDays' => 30, 'legalBasis' => 'Legitimate interest (delivery troubleshooting)', 'description' => 'Delivery records of sent e-mails (no message contents are stored).'],
        ['entity' => 'audit_logs', 'label' => 'Audit log', 'retainDays' => 730, 'action' => 'DELETE', 'minDays' => 365, 'legalBasis' => 'Legitimate interest and accountability (art. 5(2))', 'description' => 'Records of who did what in the admin. Keep at least one year.'],
        ['entity' => 'security_tokens', 'label' => 'Expired sessions and links', 'retainDays' => 7, 'action' => 'DELETE', 'minDays' => 1, 'legalBasis' => 'Security', 'description' => 'Expired sign-in sessions and used or expired e-mail links.'],
    ];

    private static function run(string $entity, CarbonInterface $cutoff, bool $dry): int
    {
        switch ($entity) {
            case 'inquiries':
                $q = fn () => Inquiry::whereIn('status', ['CLOSED', 'RESOLVED', 'INVALID'])->where('updated_at', '<', $cutoff)->where('message', '<>', '[removed: retention]');
                if ($dry) {
                    return $q()->count();
                }
                $ids = $q()->pluck('id');
                InquiryNote::whereIn('inquiry_id', $ids)->where('kind', '<>', 'STATUS')->update(['body' => '[removed: retention]']);

                return Inquiry::whereIn('id', $ids)->update(['message' => '[removed: retention]', 'subject' => '[removed]', 'payload' => null, 'contact_name' => '[removed]', 'contact_email' => 'removed@removed.invalid', 'contact_phone' => null, 'contact_address' => null]);
            case 'spam_inquiries':
                $q = Inquiry::where('status', 'SPAM')->where('created_at', '<', $cutoff);

                return $dry ? $q->count() : $q->delete();
            case 'holiday_health_data':
                $q = HolidayRequest::where('travel_to', '<', $cutoff)->where(fn ($w) => $w->whereNull('notes')->orWhere('notes', '<>', '[removed: retention]'));

                return $dry ? $q->count() : $q->update(['equipment' => json_encode(['items' => [], 'flowRate' => '']), 'existing_device' => null, 'notes' => '[removed: retention]', 'destination_address' => '{}', 'internal_notes' => null]);
            case 'email_logs':
                $q = EmailLog::where('created_at', '<', $cutoff)->whereIn('status', ['SENT', 'FAILED', 'SKIPPED']);

                return $dry ? $q->count() : $q->delete();
            case 'audit_logs':
                $q = AuditLog::where('created_at', '<', $cutoff);

                return $dry ? $q->count() : $q->delete();
            case 'security_tokens':
                $s = Session::where('expires_at', '<', $cutoff);
                $t = AuthToken::where(fn ($w) => $w->where('expires_at', '<', $cutoff)->orWhere('used_at', '<', $cutoff));

                return $dry ? $s->count() + $t->count() : $s->delete() + $t->delete();
        }

        return 0;
    }

    public static function ensurePolicies(): void
    {
        foreach (self::POLICIES as $p) {
            RetentionPolicy::firstOrCreate(['entity' => $p['entity']], ['retain_days' => $p['retainDays'], 'action' => $p['action'], 'legal_basis' => $p['legalBasis'], 'is_active' => true]);
        }
    }

    /** Applies active policies. dryRun only counts; force runs a policy even if it already ran today. */
    public static function apply(bool $dryRun = false, ?string $only = null, bool $force = false, ?CarbonInterface $now = null): array
    {
        $now ??= now();
        self::ensurePolicies();
        $results = [];
        foreach (RetentionPolicy::when($only, fn ($q) => $q->where('entity', $only))->get() as $row) {
            if (! in_array($row->entity, array_column(self::POLICIES, 'entity'), true)) {
                continue;
            }
            if (! $dryRun && ! $row->is_active) {
                $results[$row->entity] = 'inactive';

                continue;
            }
            if (! $dryRun && ! $force && $row->last_run_at && $now->getTimestamp() - $row->last_run_at->getTimestamp() < 20 * 3600) {
                $results[$row->entity] = 'already ran today';

                continue;
            }
            $count = self::run($row->entity, $now->copy()->subDays($row->retain_days), $dryRun);
            $results[$row->entity] = $count;
            if (! $dryRun) {
                RetentionPolicy::where('entity', $row->entity)->update(['last_run_at' => $now, 'last_result' => json_encode(['count' => $count, 'at' => \App\Models\Model::iso($now)])]);
            }
        }

        return $results;
    }
}

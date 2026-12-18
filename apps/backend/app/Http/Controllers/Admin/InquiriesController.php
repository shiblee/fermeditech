<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Controller;
use App\Models\Inquiry;
use App\Models\InquiryNote;
use App\Models\Model;
use App\Models\ProductTranslation;
use App\Services\Mail;
use App\Support\Actor;
use App\Support\Audit;
use App\Support\Contact;
use App\Support\Http;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Admin: messages from the website forms (Contact) and tailored advice requests (modules/crm/routes.ts). */
class InquiriesController extends Controller
{
    public const STATUSES = ['NEW', 'RESOLVED', 'CLOSED', 'SPAM', 'INVALID'];

    private const STATUS_TEXT = [
        'NEW' => ['nl' => 'Nieuw', 'en' => 'New'], 'RESOLVED' => ['nl' => 'Afgehandeld', 'en' => 'Resolved'], 'CLOSED' => ['nl' => 'Gesloten', 'en' => 'Closed'],
        'SPAM' => ['nl' => 'Spam', 'en' => 'Spam'], 'INVALID' => ['nl' => 'Ongeldig', 'en' => 'Invalid'],
    ];

    public function index(Request $request): JsonResponse
    {
        $p = Http::pagination($request);
        $f = $request->validate(['status' => ['sometimes', 'nullable', 'string', 'max:30'], 'group' => ['sometimes', Rule::in(['contact', 'advice'])]]);
        // Tailored advice (type CONSULTATION) has its own admin section; Contact shows the rest.
        $byGroup = fn ($q) => ($f['group'] ?? 'contact') === 'advice' ? $q->where('type', 'CONSULTATION') : $q->where('type', '<>', 'CONSULTATION');
        $where = function ($q) use ($byGroup, $f, $p) {
            $byGroup($q->whereNull('archived_at'));
            ! empty($f['status']) ? $q->where('status', $f['status']) : $q->whereNotIn('status', ['SPAM', 'INVALID']);
            if ($p['q']) {
                $q->where(function ($w) use ($p) {
                    $w->where('reference', 'like', "%{$p['q']}%")->orWhere('subject', 'like', "%{$p['q']}%");
                    Contact::search($w, $p['q']);
                });
            }

            return $q;
        };
        $total = $where(Inquiry::query())->count();
        $rows = $where(Inquiry::query());
        Http::sort($rows, $p['sort'], ['reference' => 'reference', 'from' => 'contact_name', 'subject' => 'subject', 'status' => 'status', 'received' => 'created_at']);
        $rows = $rows->orderByDesc('created_at')->skip(($p['page'] - 1) * $p['pageSize'])->take($p['pageSize'])->get();
        $counts = $byGroup(Inquiry::whereNull('archived_at'))->selectRaw('status, count(*) n')->groupBy('status')->pluck('n', 'status')->map(fn ($n) => (int) $n);

        return response()->json(array_merge(Http::paged($rows->map(fn ($r) => [
            'id' => $r->id, 'reference' => $r->reference, 'status' => $r->status, 'subject' => $r->subject, 'locale' => $r->locale,
            'createdAt' => Model::iso($r->created_at), 'contact' => Contact::of($r),
        ])->all(), $total, $p['page'], $p['pageSize']), ['counts' => (object) $counts->all()]));
    }

    public function show(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $i = Inquiry::with(['notes' => fn ($q) => $q->where('kind', 'STATUS')->orderBy('created_at')])->find($id) ?? throw ApiError::notFound('Inquiry');
        $actors = Actor::names($i->notes->pluck('actor_id'));
        // Status notes are stored as "FROM → TO", followed by ": note" when the admin wrote one.
        $history = [];
        foreach ($i->notes as $n) {
            if (! preg_match('/^([A-Z_]+) → ([A-Z_]+)(?:: ([\s\S]*))?$/u', $n->body, $m)) {
                continue;
            }
            $history[] = ['id' => $n->id, 'from' => $m[1], 'to' => $m[2], 'note' => ($m[3] ?? '') !== '' ? $m[3] : null, 'notified' => ! $n->is_internal,
                'at' => Model::iso($n->created_at), 'by' => isset($actors[$n->actor_id]) ? trim($actors[$n->actor_id]) : null];
        }
        $product = $i->product_id ? ProductTranslation::where('product_id', $i->product_id)->where('locale', 'nl')->first() : null;
        Audit::log($request, 'inquiry.view', 'inquiry', $id); // access to personal data is logged

        return response()->json([
            'id' => $i->id, 'reference' => $i->reference, 'type' => $i->type, 'status' => $i->status, 'subject' => $i->subject, 'message' => $i->message,
            'locale' => $i->locale, 'source' => $i->source, 'createdAt' => Model::iso($i->created_at), 'updatedAt' => Model::iso($i->updated_at), 'payload' => $i->payload,
            'contact' => array_merge(Contact::of($i), ['address' => $i->contact_address]),
            'product' => $product ? ['id' => $i->product_id, 'name' => $product->name] : null,
            'history' => $history,
        ]);
    }

    /** The only thing an admin changes: the status, with an optional note that can be e-mailed to the sender. */
    public function status(Request $request, string $id): JsonResponse
    {
        Http::uuid($id);
        $b = $request->validate(['status' => ['required', Rule::in(self::STATUSES)], 'note' => ['sometimes', 'nullable', 'string', 'max:2000'], 'notifyCustomer' => ['sometimes', 'boolean']]);
        $note = trim((string) ($b['note'] ?? ''));
        $notify = (bool) ($b['notifyCustomer'] ?? false);
        $i = Inquiry::find($id) ?? throw ApiError::notFound('Inquiry');
        if ($i->status === $b['status'] && $note === '') {
            return response()->json(['ok' => true]); // nothing to record
        }
        $now = now();
        $from = $i->status;
        DB::transaction(function () use ($i, $b, $note, $notify, $request, $now, $from) {
            $i->forceFill(['status' => $b['status']])->save();
            InquiryNote::create(['inquiry_id' => $i->id, 'kind' => 'STATUS', 'body' => "{$from} → {$b['status']}".($note !== '' ? ": {$note}" : ''), 'is_internal' => ! $notify, 'actor_id' => Actor::id($request), 'created_at' => $now]);
        });
        Audit::log($request, 'inquiry.status', 'inquiry', $id, ['from' => $from, 'to' => $b['status'], 'notified' => $notify]);
        if ($notify) {
            $locale = $i->locale === 'en' ? 'en' : 'nl';
            $p = (array) ($i->payload ?? []);
            $name = ($p['name'] ?? '') ?: (implode(' ', array_filter([$p['firstName'] ?? '', $p['lastName'] ?? ''])) ?: Contact::greeting($i));
            Mail::queue($i->contact_email, 'inquiry.update', $locale, [
                'name' => $name ?: ($locale === 'nl' ? 'heer/mevrouw' : 'Sir or Madam'), 'reference' => $i->reference, 'subject' => (string) ($i->subject ?? ''),
                'statusLabel' => self::STATUS_TEXT[$b['status']][$locale], 'note' => $note,
            ], 'inquiry', $id, "inquiry:{$id}:{$b['status']}:".$now->getTimestampMs());
        }

        return response()->json(['ok' => true]);
    }
}

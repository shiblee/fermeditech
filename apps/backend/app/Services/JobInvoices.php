<?php

namespace App\Services;

use App\Models\Company;
use App\Models\CustomerFile;
use App\Models\CustomerProfile;
use App\Models\CustomerRepairJob;
use Illuminate\Support\Facades\DB;

/**
 * The two invoices of a repair job, as PDF files the customer can download in the portal: one for the repaired
 * devices (always) and one for the loan equipment (only when the job has loan devices). Costs are entered
 * without VAT; the repair invoice adds 9% VAT, the loan equipment invoice 21%. Making them again replaces the earlier files (same invoice date).
 */
final class JobInvoices
{
    /** VAT in percent per invoice kind: repairs of medical aids 9%, loan equipment 21%. */
    public const VAT_RATES = ['repair' => 9, 'loan' => 21];

    private const NAVY = '#0A2A3F';

    private const MUTED = '#5B6B78';

    private const LEFT = 50.0;

    private const RIGHT = 545.28;

    public static function money(float $v): string
    {
        return '€ '.number_format($v, 2, ',', '.');
    }

    private static function day($d): string
    {
        return $d ? $d->format('d-m-Y') : '—';
    }

    /** Makes (or remakes) the invoices of a job (loaded with items, loans, owner, organization, location). */
    public static function create(CustomerRepairJob $j, ?string $actorId): CustomerRepairJob
    {
        // The invoice date is the day the invoices were first made; remaking them (after a change) keeps it.
        $today = $j->invoices_created_at ? $j->invoices_created_at->copy()->setTimezone('Europe/Amsterdam') : now('Europe/Amsterdam');
        $repair = self::pdf($j, 'repair', $today);
        $loan = $j->loans->count() ? self::pdf($j, 'loan', $today) : null;
        $old = array_filter([$j->repair_invoice_file_id, $j->loan_invoice_file_id]);

        DB::transaction(function () use ($j, $repair, $loan, $actorId) {
            $num = $j->order_number ?: substr($j->id, 0, 8);
            $repairFile = self::store($j, $repair, "Invoice {$num}-R repair.pdf", $actorId);
            $loanFile = $loan ? self::store($j, $loan, "Invoice {$num}-L loan equipment.pdf", $actorId) : null;
            $j->forceFill([
                'repair_invoice_file_id' => $repairFile->id, 'loan_invoice_file_id' => $loanFile?->id, 'invoices_created_at' => $j->invoices_created_at ?? now(),
                'invoice_status' => $j->invoice_status === 'NONE' ? 'OPEN' : $j->invoice_status,
            ])->save();
        });
        // The earlier invoices are replaced: remove their files (they are not linked anywhere else).
        foreach (CustomerFile::whereIn('id', $old)->get() as $f) {
            Storage::delete('PRIVATE', $f->storage_key);
            $f->delete();
        }

        return $j;
    }

    private static function store(CustomerRepairJob $j, string $pdf, string $name, ?string $actorId): CustomerFile
    {
        $key = 'cust-'.\App\Support\Crypto::randomToken(18).'.pdf';
        Storage::put('PRIVATE', $key, $pdf);

        return CustomerFile::create([
            'organization_id' => $j->organization_id, 'owner_user_id' => $j->organization_id ? null : $j->owner_user_id, 'storage_key' => $key,
            'original_name' => $name, 'mime_type' => 'application/pdf', 'size_bytes' => strlen($pdf), 'uploaded_by' => $actorId,
        ]);
    }

    /** Name and address lines of the customer the invoice is for. */
    private static function billTo(CustomerRepairJob $j): array
    {
        if ($j->organization_id) {
            $l = $j->location;

            return array_values(array_filter([$j->organization?->name, $l?->name, $l?->address, trim(($l?->postcode ?? '').' '.($l?->city ?? '')), $l?->email]));
        }
        $u = $j->owner;
        $p = $u ? CustomerProfile::find($u->id) : null;
        $company = $p?->company_id ? Company::find($p->company_id)?->name : null;

        return array_values(array_filter([$company, $u?->name, $p?->address, trim(($p?->postal_code ?? '').' '.($p?->city ?? '')), $u?->email]));
    }

    /** One invoice ('repair' or 'loan') as a PDF. */
    public static function pdf(CustomerRepairJob $j, string $kind, $date): string
    {
        $num = ($j->order_number ?: substr($j->id, 0, 8)).($kind === 'repair' ? '-R' : '-L');
        $title = $kind === 'repair' ? 'Repair' : 'Loan equipment';
        $rows = $kind === 'repair'
            ? $j->items->values()->map(fn ($i, $n) => [
                'title' => ($n + 1).'. '.trim($i->brand.' '.($i->model ?? '')),
                'serial' => $i->serial_number ?? '',
                'lines' => array_values(array_filter([$i->running_hours ? "Running hours: {$i->running_hours}" : null, $i->work_performed ? "Work performed: {$i->work_performed}" : null])),
                'amount' => (float) ($i->cost ?? 0),
            ])->all()
            : $j->loans->values()->map(fn ($l, $n) => [
                'title' => ($n + 1).'. '.trim($l->brand.' '.($l->model ?? '')),
                'serial' => $l->serial_number ?? '',
                'lines' => array_values(array_filter(['Delivered on '.self::day($l->delivered_on).' · '.($l->returned_on ? 'Returned on '.self::day($l->returned_on) : 'Not returned yet'), $l->notes ?: null])),
                'amount' => (float) ($l->cost ?? 0),
            ])->all();
        $subtotal = round(array_sum(array_column($rows, 'amount')), 2);
        $rate = self::VAT_RATES[$kind];
        $vat = intdiv((int) round($subtotal * 100) * $rate + 50, 100) / 100; // whole cents, half up

        $doc = new PdfDocument("Invoice {$num}");
        $page = 0;
        $header = function () use ($doc, &$page, $num, $title) {
            $doc->addPage();
            $page++;
            // Wordmark and company details.
            $x = self::LEFT;
            foreach ([['Fer', '#2890BA'], ['medi', '#D6323B'], ['tech', '#2890BA']] as [$part, $color]) {
                $doc->text($x, 72, $part, 22, true, $color);
                $x += PdfDocument::width($part, 22, true);
            }
            $c = Settings::COMPANY;
            $contact = (array) (Settings::get('business.contact') ?? []);
            $y = 90;
            foreach (array_filter([$c['legalName'], $c['address']['street'], $c['address']['postalCode'].' '.$c['address']['city'], $contact['customerServicePhone'] ?? null, $contact['customerServiceEmail'] ?? null]) as $line) {
                $doc->text(self::LEFT, $y, (string) $line, 9, false, self::MUTED);
                $y += 12;
            }
            $doc->text(self::RIGHT, 70, 'INVOICE', 22, true, self::NAVY, 'right');
            $doc->text(self::RIGHT, 88, $title, 11, true, '#1E7395', 'right');
            if ($page > 1) {
                $doc->text(self::RIGHT, 104, "{$num} · page {$page}", 9, false, self::MUTED, 'right');
            }
        };
        $tableHead = function (float $y) use ($doc): float {
            $doc->box(self::LEFT, $y, self::RIGHT - self::LEFT, 22, '#EAF4F8');
            $doc->text(self::LEFT + 8, $y + 15, 'Description', 9, true, self::NAVY);
            $doc->text(345, $y + 15, 'Serial number', 9, true, self::NAVY);
            $doc->text(self::RIGHT - 8, $y + 15, 'Amount (excl. VAT)', 9, true, self::NAVY, 'right');

            return $y + 22;
        };

        $header();
        // Bill to (left) and invoice details (right).
        $doc->text(self::LEFT, 175, 'Bill to', 9, true, self::MUTED);
        $y = 191;
        foreach (self::billTo($j) as $n => $line) {
            $doc->text(self::LEFT, $y, $line, 10, $n === 0, '#1F2933');
            $y += 14;
        }
        $meta = [['Invoice number', $num], ['Invoice date', $date->format('d-m-Y')], ['Order number', $j->order_number ?: '—'],
            ['Pickup date', self::day($j->pickup_date)], ['Delivery date', self::day($j->delivery_date)]];
        $my = 175;
        foreach ($meta as [$k, $v]) {
            $doc->text(380, $my, $k, 9, false, self::MUTED);
            $doc->text(self::RIGHT, $my, $v, 9, true, '#1F2933', 'right');
            $my += 15;
        }

        $y = $tableHead(max($y, $my) + 20);
        $descWidth = 345 - self::LEFT - 20;
        foreach ($rows as $r) {
            $lines = [];
            foreach ($r['lines'] as $l) {
                array_push($lines, ...PdfDocument::wrap($l, 8.5, $descWidth));
            }
            $height = 20 + count($lines) * 11 + 6;
            if ($y + $height > 760) {
                $header();
                $y = $tableHead(130);
            }
            $doc->text(self::LEFT + 8, $y + 16, PdfDocument::wrap($r['title'], 10, $descWidth, true)[0], 10, true, '#1F2933');
            $doc->text(345, $y + 16, $r['serial'] ?: '—', 9.5, false, '#1F2933');
            $doc->text(self::RIGHT - 8, $y + 16, self::money($r['amount']), 10, false, '#1F2933', 'right');
            $ly = $y + 29;
            foreach ($lines as $l) {
                $doc->text(self::LEFT + 8, $ly, $l, 8.5, false, self::MUTED);
                $ly += 11;
            }
            $y += $height;
            $doc->line(self::LEFT, $y, self::RIGHT, $y);
        }

        if ($y + 90 > 790) {
            $header();
            $y = 130;
        }
        $y += 20;
        foreach ([['Subtotal (excl. VAT)', self::money($subtotal), false], ["VAT {$rate}%", self::money($vat), false]] as [$k, $v, $b]) {
            $doc->text(380, $y, $k, 10, $b, '#1F2933');
            $doc->text(self::RIGHT - 8, $y, $v, 10, $b, '#1F2933', 'right');
            $y += 17;
        }
        $doc->line(370, $y - 8, self::RIGHT, $y - 8, self::NAVY, 1);
        $y += 6;
        $doc->text(380, $y, 'Total (incl. VAT)', 11.5, true, self::NAVY);
        $doc->text(self::RIGHT - 8, $y, self::money($subtotal + $vat), 11.5, true, self::NAVY, 'right');

        $doc->line(self::LEFT, 790, self::RIGHT, 790);
        $doc->text(self::LEFT, 805, 'Amounts in euros. Please quote invoice number '.$num.' with your payment.', 8.5, false, self::MUTED);
        $c = Settings::COMPANY;
        $doc->text(self::LEFT, 817, $c['legalName'].' · '.$c['address']['street'].', '.$c['address']['postalCode'].' '.$c['address']['city'], 8.5, false, self::MUTED);

        return $doc->output();
    }
}

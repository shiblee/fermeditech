<?php

namespace App\Console\Commands;

use App\Models\CustomerLocation;
use App\Models\CustomerOrganization;
use App\Models\CustomerRepairJob;
use App\Services\CustomerPortal;
use Illuminate\Console\Command;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/**
 * Imports the customer from the old portal (oud.fermeditech-portaal.nl/axioncontinu): Axion Continu with its
 * 12 branches and, with --with-jobs, the repair rounds shown there. Safe to run again: existing branches and
 * jobs are not duplicated. No sign-in accounts are made; an admin adds those in Customer portal.
 */
class ImportAxionContinu extends Command
{
    protected $signature = 'customers:import-axion {--logo= : Path to the Axion Continu logo (JPEG/PNG)} {--with-jobs : Also import the repair rounds of the old portal}';

    protected $description = 'Import Axion Continu and its branches from the old customer portal';

    private const FM = 'Anne Dullon Dirkse';

    /** name, address, postcode, city, contact, phone, e-mail */
    private const BRANCHES = [
        ['Bijnkershoek', 'Van Bijnkershoeklaan 250', '3527 XL', 'Utrecht', null, '030 296 85 00', 'bijnkershoek@axioncontinu.nl'],
        ['De Componist', 'Georg Jarnostraat 14 20', '3543 BX', 'Utrecht', null, '030 686 63 30', 'componist@axioncontinu.nl'],
        ['De Drie Ringen', 'Kandinskystraat 40', '3544 NV', 'Utrecht', null, '030 686 69 50', 'drieringen@axioncontinu.nl'],
        ['De Gildenborgh', 'Beneluxlaan 926', '3526 KJ', 'Utrecht', null, '030 282 23 33', 'gildenborgh@axioncontinu.nl'],
        ['De Parkgraaf', 'Beneluxlaan 926', '3526 KJ', 'Utrecht', 'Mervin TD', '030 282 23 11', 'parkgraaf@axioncontinu.nl'],
        ['Domstate', 'Beneluxlaan 928', '3526 KJ', 'Utrecht', 'Mervin TD', '030 282 05 00', 'info@domstate.nl'],
        ['IJsselwaerde', 'Kronenburgplantsoen 3', '3401 BN', 'IJsselstein', null, '030 688 19 14', 'isselwaerde@axioncontinu.nl'],
        ['De Ingelanden', 'Louis Armstronglaan 800', '3543 EB', 'Utrecht', null, '0800 236 584 78', 'ingelanden@axioncontinu.nl'],
        ['De Schutse', 'Anna van Burenstraat 40', '3411 AK', 'Lopik', null, '0348 55 17 24', 'schutse@axioncontinu.nl'],
        ['Huis aan de Vecht', 'Costa Ricadreef 9', '3563 TA', 'Utrecht', 'Martijn Bloos', '030 264 66 68', 'hadv@axioncontinu.nl'],
        ['Marienstein', 'Benschopperweg 14', '3401 BX', 'IJsselstein', null, '030 688 17 14', 'marienstein@axioncontinu.nl'],
        ['Hospice Dementer', 'Weltevreden 3', '3731 AL', 'De Bilt', null, '030 221 13 55', 'contact@hospicedementer.nl'],
    ];

    /** The old portal's dashboard: branch => [invoice status, order number]; every round 20-05-2026 → 20-06-2026. */
    private const JOBS = [
        'Bijnkershoek' => ['PAID', null], 'De Componist' => ['OPEN', null], 'De Drie Ringen' => ['PAID', null], 'De Gildenborgh' => ['OPEN', null],
        'De Parkgraaf' => ['OPEN', null], 'Domstate' => ['PAID', null], 'IJsselwaerde' => ['PAID', null], 'De Ingelanden' => ['PAID', null],
        'De Schutse' => ['PAID', null], 'Huis aan de Vecht' => ['PAID', '5487236'], 'Marienstein' => ['PAID', null], 'Hospice Dementer' => ['PAID', null],
    ];

    private const WORK = 'Zuurstofconcentrator gedemonteerd en de defecte sieve beds vervangen. Het systeem opnieuw gemonteerd, gecontroleerd op lekkages en de werking getest. Na controle functioneert de zuurstofconcentrator weer volgens de specificaties.';

    /** Devices the old portal listed per branch: brand, model, serial number, running hours, work performed. */
    private const DEVICES = [
        'Huis aan de Vecht' => [['Visionaire', '5', '1226589', '30058', self::WORK], ['Visionaire', '5', '8096222', '11623', self::WORK], ['Kröber', '4.0', '666580', '11051', self::WORK]],
        'Bijnkershoek' => [['Kröber', '4.0', 'HA201000500005', '976522', null], ['Cilinder', '1.5 pulse', 'CP68689874563', 'nvt', null], ['DeVilbiss', null, '44003398121', '000987', null],
            ['Inogen', 'G3', 'IN88877465', '325546', null], ['Invacare', null, 'HA680229988711', '1066529', null]],
    ];

    public function handle(): int
    {
        $org = CustomerOrganization::firstOrCreate(['name' => 'Axion Continu'], ['email' => null, 'phone' => null, 'is_active' => true]);
        $this->info(($org->wasRecentlyCreated ? 'Created' : 'Found').' customer Axion Continu');
        if (($logo = $this->option('logo')) && ! $org->logo_file_id) {
            $f = CustomerPortal::storeFile(new UploadedFile($logo, basename($logo), null, null, true), $org->id, null);
            $org->forceFill(['logo_file_id' => $f->id])->save();
            $this->info('Logo stored');
        }
        $made = 0;
        foreach (self::BRANCHES as [$name, $address, $postcode, $city, $contact, $phone, $email]) {
            $l = CustomerLocation::firstOrCreate(['organization_id' => $org->id, 'name' => $name], [
                'address' => $address, 'postcode' => $postcode, 'city' => $city, 'contact_name' => $contact, 'phone' => $phone, 'email' => $email, 'facility_manager' => self::FM, 'is_active' => true,
            ]);
            $made += $l->wasRecentlyCreated ? 1 : 0;
        }
        $this->info("Branches: {$made} added, ".(count(self::BRANCHES) - $made).' already there');
        if (! $this->option('with-jobs')) {
            return self::SUCCESS;
        }
        $jobs = 0;
        DB::transaction(function () use ($org, &$jobs) {
            $locations = CustomerLocation::where('organization_id', $org->id)->get()->keyBy('name');
            foreach (self::JOBS as $branch => [$invoice, $order]) {
                $l = $locations[$branch];
                if (CustomerRepairJob::where('location_id', $l->id)->where('pickup_date', '2026-05-20')->exists()) {
                    continue;
                }
                $j = CustomerRepairJob::create([
                    'organization_id' => $org->id, 'location_id' => $l->id, 'order_number' => $order, 'status' => 'DELIVERED',
                    'pickup_date' => '2026-05-20', 'delivery_date' => '2026-06-20', 'contact_name' => $l->contact_name, 'contact_phone' => $l->phone, 'invoice_status' => $invoice,
                ]);
                foreach (self::DEVICES[$branch] ?? [] as $n => [$brand, $model, $serial, $hours, $work]) {
                    $j->items()->create(['brand' => $brand, 'model' => $model, 'serial_number' => $serial, 'running_hours' => $hours, 'work_performed' => $work, 'position' => $n]);
                }
                $jobs++;
            }
        });
        $this->info("Repair rounds: {$jobs} added");

        return self::SUCCESS;
    }
}

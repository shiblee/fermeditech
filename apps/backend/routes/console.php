<?php

use App\Models\EmailLog;
use App\Services\Mail;
use App\Services\Pages;
use App\Services\Retention;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

// Started in the background by Mail::queue() for each new e-mail: sends everything that is due, right away.
Artisan::command('mail:send-queued', function () {
    // Started the moment an e-mail is queued; tries again for a few seconds in case the e-mail is not visible yet.
    $sent = 0;
    for ($try = 0; $try < 5; $try++) {
        $now = Mail::processQueue(50);
        $sent += $now;
        if ($now > 0 || ! EmailLog::where('status', 'QUEUED')->where('created_at', '>=', now()->subMinute())->exists()) {
            break;
        }
        sleep(1);
    }
    $this->line(now()->format('Y-m-d H:i:s.v').' sent '.$sent);
})->purpose('Send the queued e-mails now');

// Background jobs (core/jobs.ts in the Node.js version). On cPanel one cron job runs the scheduler every minute:
//   * * * * * cd /home/<account>/fermeditech && php artisan schedule:run >> /dev/null 2>&1
// withoutOverlapping() stops a second run from starting while the previous one is still busy.
Schedule::call(fn () => Mail::processQueue())->name('email-queue')->everyMinute()->withoutOverlapping();
Schedule::call(fn () => Pages::publishScheduled())->name('scheduled-publication')->everyMinute()->withoutOverlapping();
Schedule::call(fn () => Retention::apply())->name('retention')->hourly()->withoutOverlapping();

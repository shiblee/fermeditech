<?php

use App\Services\Mail;
use App\Services\Pages;
use App\Services\Retention;
use Illuminate\Support\Facades\Schedule;

// Background jobs (core/jobs.ts in the Node.js version). On cPanel one cron job runs the scheduler every minute:
//   * * * * * cd /home/<account>/fermeditech && php artisan schedule:run >> /dev/null 2>&1
// withoutOverlapping() stops a second run from starting while the previous one is still busy.
Schedule::call(fn () => Mail::processQueue())->name('email-queue')->everyMinute()->withoutOverlapping();
Schedule::call(fn () => Pages::publishScheduled())->name('scheduled-publication')->everyMinute()->withoutOverlapping();
Schedule::call(fn () => Retention::apply())->name('retention')->hourly()->withoutOverlapping();

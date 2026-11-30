import { createApp } from "./app.js";
import { env } from "./core/env.js";
import { prisma } from "./core/db.js";
import { registerJob, startJobs, stopJobs } from "./core/jobs.js";
import { processEmailQueue } from "./core/mail.js";
import { runReminders } from "./modules/devices/service.js";
import { expireQuotations } from "./modules/quotations/routes.js";
import { publishScheduled } from "./modules/pages/scheduler.js";
import { runRetention } from "./modules/retention/service.js";

registerJob("email-queue", 30_000, () => processEmailQueue(50));
registerJob("device-reminders", 60 * 60_000, () => runReminders());
registerJob("quotation-expiry", 60 * 60_000, () => expireQuotations());
registerJob("scheduled-publication", 60_000, () => publishScheduled());
registerJob("retention", 60 * 60_000, () => runRetention()); // each policy runs at most once a day

const server = createApp().listen(env.PORT, "127.0.0.1", () => {
  console.log(`[api] listening on http://127.0.0.1:${env.PORT}`);
  startJobs();
});

server.on("error", (err: NodeJS.ErrnoException) => {
  console.error(err.code === "EADDRINUSE" ? `[api] port ${env.PORT} is already in use; set PORT in .env` : err);
  process.exit(1);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopJobs();
    server.close(() => void prisma.$disconnect().finally(() => process.exit(0)));
  });
}

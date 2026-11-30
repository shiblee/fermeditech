// In-process job scheduler. Each run takes a PostgreSQL transaction-level advisory lock, so with
// several API instances only one executes a given job at a time. Jobs must be idempotent
// (reminders use reminder_dispatches; e-mails use idempotency keys and atomic claims).
import { prisma } from "./db.js";
import { env } from "./env.js";

interface Job { name: string; everyMs: number; run: () => Promise<unknown> }
const jobs: Job[] = [];
const timers: NodeJS.Timeout[] = [];

export function registerJob(name: string, everyMs: number, run: () => Promise<unknown>) {
  jobs.push({ name, everyMs, run });
}

function lockId(name: string) {
  let h = 0;
  for (const c of `ft-job:${name}`) h = (Math.imul(31, h) + c.charCodeAt(0)) | 0;
  return h;
}

export async function runJobOnce(job: Job) {
  try {
    await prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(${lockId(job.name)}) AS ok`;
      if (row?.ok) await job.run();
    }, { timeout: 10 * 60_000, maxWait: 10_000 });
  } catch (err) {
    console.error(`[jobs] ${job.name} failed:`, err);
  }
}

export function startJobs() {
  const enabled = env.JOBS_ENABLED ? env.JOBS_ENABLED === "true" : env.NODE_ENV !== "test";
  if (!enabled) return;
  for (const job of jobs) {
    timers.push(setTimeout(() => void runJobOnce(job), 5_000));
    timers.push(setInterval(() => void runJobOnce(job), job.everyMs));
  }
  console.log(`[jobs] started: ${jobs.map((j) => j.name).join(", ")}`);
}

export function stopJobs() {
  for (const t of timers) clearInterval(t);
  timers.length = 0;
}

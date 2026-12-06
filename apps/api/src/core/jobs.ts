// In-process job scheduler. Each run takes a MySQL named lock (GET_LOCK, held by the transaction's connection),
// so with several API instances only one executes a given job at a time. Jobs must be idempotent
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
      const name = `ft-job:${lockId(job.name)}`;
      const [row] = await tx.$queryRaw<{ ok: bigint | number | null }[]>`SELECT GET_LOCK(${name}, 0) AS ok`;
      if (Number(row?.ok) !== 1) return;
      try {
        await job.run();
      } finally {
        await tx.$queryRaw`SELECT RELEASE_LOCK(${name})`;
      }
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

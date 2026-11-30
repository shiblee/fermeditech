// After any successful admin change, ask the web app to drop its cached public data.
// Debounced so bulk edits trigger one call; failures are logged, never surfaced to the admin.
import type { NextFunction, Request, Response } from "express";
import { env } from "./env.js";

let timer: NodeJS.Timeout | null = null;

function schedule() {
  if (!env.REVALIDATE_SECRET) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    fetch(`${env.WEB_INTERNAL_URL}/revalidate`, { method: "POST", headers: { "x-revalidate-secret": env.REVALIDATE_SECRET! }, signal: AbortSignal.timeout(5000) })
      .then((r) => { if (!r.ok) console.warn(`[revalidate] web app answered ${r.status}`); })
      .catch((e) => console.warn(`[revalidate] web app not reachable: ${(e as Error).message}`));
  }, 300);
}

/** Immediate, awaited variant for command-line scripts that exit straight after. */
export async function revalidateNow() {
  if (!env.REVALIDATE_SECRET) return false;
  const r = await fetch(`${env.WEB_INTERNAL_URL}/revalidate`, { method: "POST", headers: { "x-revalidate-secret": env.REVALIDATE_SECRET }, signal: AbortSignal.timeout(5000) }).catch(() => null);
  return Boolean(r?.ok);
}

/** Asks the web app to refresh its cached public data (debounced). */
export const triggerRevalidate = () => schedule();

export function revalidateOnChange(req: Request, res: Response, next: NextFunction) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.on("finish", () => {
      if (res.statusCode < 400) schedule();
    });
  }
  next();
}

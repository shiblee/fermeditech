// Human-readable references (INQ-2026-000123). Atomic per prefix and year; never used for authorization.
import type { Tx } from "./db.js";

export async function nextReference(tx: Tx, prefix: string): Promise<string> {
  const year = new Date().getFullYear();
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO reference_counters (prefix, year, value) VALUES (${prefix}, ${year}, 1)
    ON CONFLICT (prefix, year) DO UPDATE SET value = reference_counters.value + 1
    RETURNING value`;
  return `${prefix}-${year}-${String(rows[0]!.value).padStart(6, "0")}`;
}

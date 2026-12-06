// Human-readable references (INQ-2026-000123). Atomic per prefix and year; never used for authorization.
import type { Tx } from "./db.js";

export async function nextReference(tx: Tx, prefix: string): Promise<string> {
  const year = new Date().getFullYear();
  // MySQL has no RETURNING: LAST_INSERT_ID(expr) remembers the new value for this connection (the transaction's).
  await tx.$executeRaw`
    INSERT INTO reference_counters (prefix, year, value) VALUES (${prefix}, ${year}, LAST_INSERT_ID(1))
    ON DUPLICATE KEY UPDATE value = LAST_INSERT_ID(value + 1)`;
  const rows = await tx.$queryRaw<{ value: bigint | number }[]>`SELECT LAST_INSERT_ID() AS value`;
  return `${prefix}-${year}-${String(Number(rows[0]!.value)).padStart(6, "0")}`;
}

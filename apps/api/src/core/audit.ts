import type { Request } from "express";
import { prisma, type Tx } from "./db.js";

const REDACT = /password|secret|token|hash|smtp_pass|apikey|api_key/i;

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, REDACT.test(k) ? "[redacted]" : redact(v)]),
    );
  }
  return value;
}

export async function audit(
  req: Request,
  action: string,
  entityType: string,
  entityId: string,
  changes?: unknown,
  tx: Tx | typeof prisma = prisma,
) {
  await tx.auditLog.create({
    data: {
      actorId: req.auth?.user.id ?? null,
      action,
      entityType,
      entityId,
      changes: changes === undefined ? undefined : (redact(changes) as object),
      ip: req.ip ?? null,
      userAgent: req.get("user-agent")?.slice(0, 300) ?? null,
    },
  });
}

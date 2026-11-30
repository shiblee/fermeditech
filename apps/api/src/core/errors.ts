import type { ErrorRequestHandler, RequestHandler } from "express";
import { z } from "zod";
import { isProd } from "./env.js";

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = "Resource") => new AppError(404, "NOT_FOUND", `${what} not found`);
export const forbidden = (message = "You do not have permission for this action") =>
  new AppError(403, "FORBIDDEN", message);
export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, "BAD_REQUEST", message, details);
export const conflict = (message: string, details?: unknown) => new AppError(409, "CONFLICT", message, details);

/** Wraps async handlers so rejected promises reach the error handler. */
export const ah =
  (fn: (...args: Parameters<RequestHandler>) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "The submitted data is invalid",
        details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
    });
    return;
  }
  // Prisma unique-constraint violation
  if (typeof err === "object" && err && "code" in err && (err as { code: string }).code === "P2002") {
    res.status(409).json({ error: { code: "CONFLICT", message: "A record with these values already exists" } });
    return;
  }
  if (err?.type === "entity.too.large") {
    res.status(413).json({ error: { code: "TOO_LARGE", message: "Request body too large" } });
    return;
  }
  console.error(`[${req.method} ${req.path}]`, err);
  res.status(500).json({
    error: { code: "INTERNAL", message: "An unexpected error occurred", ...(isProd ? {} : { debug: String(err) }) },
  });
};

/** True when PostgreSQL rejected an equipment reservation because it overlaps another (exclusion constraint). */
export function isReservationOverlap(e: unknown): boolean {
  const text = `${(e as { message?: string })?.message ?? ""} ${JSON.stringify((e as { meta?: unknown })?.meta ?? {})} ${String((e as { cause?: unknown })?.cause ?? "")}`;
  return text.includes("equipment_reservations_no_overlap") || text.includes("23P01");
}

import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  /** Public origin of the web app; requests from other origins are rejected for state changes. */
  WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  /** 32-byte hex key for AES-256-GCM encryption of secrets (MFA secrets, SMTP passwords). */
  APP_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, "APP_ENCRYPTION_KEY must be 64 hex chars"),
  STORAGE_DIR: z.string().default("./storage"),
  STAFF_SESSION_IDLE_MIN: z.coerce.number().default(30),
  STAFF_SESSION_MAX_HOURS: z.coerce.number().default(12),
  CUSTOMER_SESSION_DAYS: z.coerce.number().default(14),
  /** Web app address reachable from the API, and the shared secret for cache revalidation (optional). */
  WEB_INTERNAL_URL: z.string().url().default("http://127.0.0.1:3100"),
  REVALIDATE_SECRET: z.string().min(32).optional(),
  /** SMTP connection, e.g. smtps://user:pass@smtp.example.com:465. Empty: e-mails are written to STORAGE_DIR/mail-outbox (development). */
  SMTP_URL: z.string().optional().default(""),
  MAIL_FROM: z.string().default("Fermeditech <no-reply@fermeditech.nl>"),
  /** Background jobs (e-mail queue, reminders). Off in tests, which call the job functions directly. */
  JOBS_ENABLED: z.enum(["true", "false"]).optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment:", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";

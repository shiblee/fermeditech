import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(4000),
  /** Listen address. 127.0.0.1 on a server behind a local proxy; 0.0.0.0 inside a container. */
  HOST: z.string().default("127.0.0.1"),
  DATABASE_URL: z.string().min(1),
  /** Public origin of the web app; requests from other origins are rejected for state changes. */
  WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  /** 32-byte hex key for AES-256-GCM encryption of secrets (MFA secrets, SMTP passwords). */
  APP_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, "APP_ENCRYPTION_KEY must be 64 hex chars"),
  STORAGE_DIR: z.string().default("./storage"),
  /** Two-factor authentication for staff roles that ask for it. Off unless set to "true". */
  STAFF_MFA_REQUIRED: z.enum(["true", "false"]).default("false"),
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
  /** File storage: "local" (STORAGE_DIR on this server) or "s3" (any S3-compatible service). */
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  S3_ENDPOINT: z.string().optional().default(""),
  S3_REGION: z.string().default("eu-central-1"),
  S3_BUCKET_PUBLIC: z.string().optional().default(""),
  S3_BUCKET_PRIVATE: z.string().optional().default(""),
  S3_ACCESS_KEY_ID: z.string().optional().default(""),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(""),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).optional(),
  /** Public base address of the public bucket (CDN), e.g. https://cdn.fermeditech.nl */
  S3_PUBLIC_URL: z.string().optional().default(""),
  /** ClamAV daemon (clamd) for scanning uploads. Empty: uploads are not scanned (development only). */
  CLAMAV_HOST: z.string().optional().default(""),
  CLAMAV_PORT: z.coerce.number().int().default(3310),
}).superRefine((e, ctx) => {
  if (e.STORAGE_DRIVER === "s3") {
    for (const k of ["S3_BUCKET_PUBLIC", "S3_BUCKET_PRIVATE", "S3_PUBLIC_URL"] as const) if (!e[k]) ctx.addIssue({ code: "custom", path: [k], message: "required when STORAGE_DRIVER=s3" });
  }
  if (e.NODE_ENV === "production" && !e.CLAMAV_HOST) console.warn("Warning: CLAMAV_HOST is not set; uploaded files are not scanned for malware.");
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment:", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";

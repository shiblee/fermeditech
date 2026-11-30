// Transactional e-mail (spec §24): queued in email_logs, delivered by a background job with
// retries and exponential back-off. Idempotency keys stop duplicate sends.
// Transports: SMTP when SMTP_URL is set; otherwise a development outbox (.eml files),
// and an in-memory outbox in tests.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer, { type Transporter } from "nodemailer";
import { Prisma } from "../generated/prisma/client.js";
import { prisma, type Tx } from "./db.js";
import { env } from "./env.js";
import { randomToken } from "./crypto.js";
import { EMAIL_TEMPLATES } from "../modules/email/templates.js";
import { getSettingsMap } from "../modules/settings/service.js";

export interface QueueEmail {
  to: string;
  templateKey: keyof typeof EMAIL_TEMPLATES | string;
  locale: string;
  vars: Record<string, string>;
  relatedType?: string;
  relatedId?: string;
  /** Same key = same e-mail; a second call is ignored. Defaults to a random key. */
  idempotencyKey?: string;
}

export interface RenderedEmail { subject: string; text: string; html: string }

const MAX_RETRIES = 5;

export async function queueEmail(e: QueueEmail, tx: Tx | typeof prisma = prisma) {
  if (!EMAIL_TEMPLATES[e.templateKey]) throw new Error(`Unknown e-mail template ${e.templateKey}`);
  const key = e.idempotencyKey ?? `${e.templateKey}:${randomToken(12)}`;
  await tx.emailLog.upsert({
    where: { idempotencyKey: key },
    create: {
      idempotencyKey: key, recipient: e.to.toLowerCase(), templateKey: e.templateKey, locale: e.locale === "en" ? "en" : "nl",
      relatedType: e.relatedType ?? null, relatedId: e.relatedId ?? null, payload: e.vars, nextAttemptAt: new Date(),
    },
    update: {},
  });
  if (env.NODE_ENV !== "test") setImmediate(() => void processEmailQueue().catch((err) => console.error("[mail]", err)));
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const fill = (tpl: string, vars: Record<string, string>, esc: (s: string) => string) =>
  tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => esc(vars[k] ?? ""));

/** Renders a template. `draft` renders unsaved editor content (preview) instead of the stored version. */
export async function renderEmail(templateKey: string, locale: string, vars: Record<string, string>, draft?: { subject: string; bodyText: string }): Promise<RenderedEmail> {
  const def = EMAIL_TEMPLATES[templateKey];
  if (!def) throw new Error(`Unknown e-mail template ${templateKey}`);
  const lang = locale === "en" ? "en" : "nl";
  const override = draft ? { ...draft, bodyHtml: "" } : await prisma.emailTemplateTranslation.findFirst({ where: { locale: lang, template: { key: templateKey } } });
  const settings = await getSettingsMap(["general.company", "business.contact", "general.address", "branding.colors"]);
  const company = settings["general.company"]?.name ?? "Fermeditech";
  const contact = settings["business.contact"] ?? {};
  const primary = settings["branding.colors"]?.primary ?? "#1E7395";
  const navy = settings["branding.colors"]?.navy ?? "#0A2A3F";
  const t = def[lang];
  const subject = fill(override?.subject ?? t.subject, vars, (s) => s);
  const bodyText = override?.bodyText ?? t.body;
  const action = t.action && vars.actionUrl ? { label: t.action, url: vars.actionUrl } : null;

  const footer = lang === "nl"
    ? `${company} · Klantenservice ${contact.customerServicePhone ?? ""} · 24/7 storingsdienst ${contact.emergencyPhone ?? ""}`
    : `${company} · Customer service ${contact.customerServicePhone ?? ""} · 24/7 breakdown service ${contact.emergencyPhone ?? ""}`;
  const text = [fill(bodyText, vars, (s) => s), action ? `${action.label}: ${action.url}` : "", `—\n${footer}`].filter(Boolean).join("\n\n");

  // Template text is escaped as well as the variables: templates are editable by staff.
  const paragraphs = fill(escapeHtml(bodyText), vars, escapeHtml).split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px">${p.replace(/\n/g, "<br>")}</p>`).join("");
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="background:${primary};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;display:inline-block">${escapeHtml(action.label)}</a></p><p style="margin:0 0 16px;font-size:13px;color:#4b5563">${lang === "nl" ? "Werkt de knop niet? Kopieer deze link:" : "Button not working? Copy this link:"}<br><span style="word-break:break-all">${escapeHtml(action.url)}</span></p>`
    : "";
  const html = override?.bodyHtml
    ? fill(override.bodyHtml, vars, escapeHtml)
    : `<!doctype html><html lang="${lang}"><body style="margin:0;background:#f3f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937;line-height:1.55">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:${navy};padding:18px 28px;color:#ffffff;font-size:20px;font-weight:700">${escapeHtml(company)}</td></tr>
<tr><td style="padding:28px">${paragraphs}${button}</td></tr>
<tr><td style="padding:16px 28px;background:#f8fafc;font-size:12px;color:#4b5563">${escapeHtml(footer)}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

/* ───── Transports ───── */

export interface SentMail extends RenderedEmail { to: string; templateKey: string; vars: Record<string, string> }
/** Test-only outbox. */
export const memoryOutbox: SentMail[] = [];

let smtp: Transporter | null = null;
async function deliver(to: string, templateKey: string, vars: Record<string, string>, m: RenderedEmail): Promise<string> {
  if (env.NODE_ENV === "test") {
    memoryOutbox.push({ to, templateKey, vars, ...m });
    return `memory-${memoryOutbox.length}`;
  }
  if (env.SMTP_URL) {
    smtp ??= nodemailer.createTransport(env.SMTP_URL);
    const info = await smtp.sendMail({ from: env.MAIL_FROM, to, subject: m.subject, text: m.text, html: m.html });
    return info.messageId;
  }
  // Development outbox: open the .eml file in any mail client, or follow the link printed below.
  const dir = path.resolve(env.STORAGE_DIR, "mail-outbox");
  await mkdir(dir, { recursive: true });
  const raw = await new Promise<Buffer>((resolve, reject) =>
    nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail({ from: env.MAIL_FROM, to, subject: m.subject, text: m.text, html: m.html }, (err, info) => (err ? reject(err) : resolve(info.message as Buffer))),
  );
  const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}-${templateKey}.eml`);
  await writeFile(file, raw);
  console.log(`[mail] (dev outbox) to ${to}: ${m.subject}${vars.actionUrl ? `\n[mail]   link: ${vars.actionUrl}` : ""}`);
  return `outbox:${path.basename(file)}`;
}

let running = false;
/** Delivers due e-mails. Safe to call often; one run at a time per process, rows are claimed atomically. */
export async function processEmailQueue(limit = 20) {
  if (running) return 0;
  running = true;
  let sent = 0;
  try {
    const due = await prisma.emailLog.findMany({
      where: { status: "QUEUED", OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: new Date() } }] },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
    for (const row of due) {
      // Claim: only one worker moves QUEUED → SENDING.
      const claimed = await prisma.emailLog.updateMany({ where: { id: row.id, status: "QUEUED" }, data: { status: "SENDING" } });
      if (!claimed.count) continue;
      try {
        const vars = (row.payload ?? {}) as Record<string, string>;
        const rendered = await renderEmail(row.templateKey, row.locale, vars);
        const id = await deliver(row.recipient, row.templateKey, vars, rendered);
        await prisma.emailLog.update({ where: { id: row.id }, data: { status: "SENT", sentAt: new Date(), providerMessageId: id, subject: rendered.subject, payload: Prisma.DbNull, failureReason: null } });
        sent++;
      } catch (err) {
        const retries = row.retryCount + 1;
        const giveUp = retries >= MAX_RETRIES;
        await prisma.emailLog.update({
          where: { id: row.id },
          data: {
            status: giveUp ? "FAILED" : "QUEUED", retryCount: retries, failureReason: String(err).slice(0, 500),
            nextAttemptAt: giveUp ? null : new Date(Date.now() + 2 ** retries * 60_000),
            ...(giveUp ? { payload: Prisma.DbNull } : {}),
          },
        });
      }
    }
  } finally {
    running = false;
  }
  return sent;
}

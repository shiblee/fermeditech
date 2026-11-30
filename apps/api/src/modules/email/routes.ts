// Admin: e-mail delivery log (spec §24). Message bodies are not stored; only metadata.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { env } from "../../core/env.js";
import { processEmailQueue, queueEmail, renderEmail } from "../../core/mail.js";
import { EMAIL_TEMPLATES } from "./templates.js";

export const adminEmailLogsRouter = Router();

adminEmailLogsRouter.get(
  "/",
  requirePermission("email_logs.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ status: z.enum(["QUEUED", "SENDING", "SENT", "FAILED", "SKIPPED"]).optional() }), req);
    const where = {
      ...(f.status ? { status: f.status } : {}),
      ...(f.q ? { OR: [{ recipient: { contains: f.q, mode: "insensitive" as const } }, { templateKey: { contains: f.q } }, { subject: { contains: f.q, mode: "insensitive" as const } }] } : {}),
    };
    const [total, items, counts] = await Promise.all([
      prisma.emailLog.count({ where }),
      prisma.emailLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize, omit: { payload: true } }),
      prisma.emailLog.groupBy({ by: ["status"], _count: true }),
    ]);
    res.json({ ...paged(items, total, f.page, f.pageSize), counts: Object.fromEntries(counts.map((c) => [c.status, c._count])), transport: env.SMTP_URL ? "smtp" : "outbox" });
  }),
);

adminEmailLogsRouter.post(
  "/:id/retry",
  requirePermission("email_logs.manage"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const row = await prisma.emailLog.findUnique({ where: { id } });
    if (!row) throw notFound("E-mail");
    // Template variables are deleted after the final failure, so only queued messages can be pushed again.
    if (row.status !== "QUEUED") throw conflict(row.status === "FAILED" ? "This e-mail failed permanently. Trigger the action again (for example, resend the invitation)." : "Only queued e-mails can be retried");
    await prisma.emailLog.update({ where: { id }, data: { nextAttemptAt: new Date() } });
    await processEmailQueue();
    await audit(req, "email.retry", "email_log", id);
    res.json({ ok: true });
  }),
);

/* ───── Template editor (spec §24) ───── */


export const adminEmailTemplatesRouter = Router();

const GROUP: Record<string, string> = { auth: "Accounts", org: "Accounts", device: "Devices", service: "Service", quotation: "Quotations", rental: "Rentals", holiday: "Holiday oxygen", training: "Training" };
const sample = (v: string) => ({ firstName: "Jan", reference: "SRV-2026-000123", actionUrl: `${env.WEB_ORIGIN}/portal`, deviceName: "Invacare Perfecto2 V", serialNumber: "PV123456", note: "Voorbeeldnotitie van Fermeditech.", total: "€ 1.250,00", validUntil: "31 januari 2027", title: "Zuurstofconcentrator", organizationName: "Zorggroep Voorbeeld", inviterName: "Anna de Vries", period: "1 – 14 juli 2027", destination: "Nice, Frankrijk", when: "dinsdag 12 januari 2027, 10:00–12:00", statusLabel: "Ingepland", course: "Veilig werken met zuurstof", newEmail: "nieuw@voorbeeld.nl" } as Record<string, string>)[v] ?? `[${v}]`;

adminEmailTemplatesRouter.get(
  "/",
  requirePermission("email_templates.view"),
  ah(async (_req, res) => {
    const overrides = await prisma.emailTemplateTranslation.findMany({ include: { template: { select: { key: true } } } });
    res.json({
      items: Object.entries(EMAIL_TEMPLATES).map(([key, def]) => ({
        key, group: GROUP[key.split(".")[0]!] ?? "Other", variables: def.variables,
        subject: def.nl.subject,
        customised: Object.fromEntries(["nl", "en"].map((l) => { const o = overrides.find((x) => x.template.key === key && x.locale === l); return [l, o ? o.updatedAt : null]; })),
      })),
    });
  }),
);

adminEmailTemplatesRouter.get(
  "/:key",
  requirePermission("email_templates.view"),
  ah(async (req, res) => {
    const key = String(req.params.key);
    const def = EMAIL_TEMPLATES[key];
    if (!def) throw notFound("Template");
    const overrides = await prisma.emailTemplateTranslation.findMany({ where: { template: { key } } });
    res.json({
      key, variables: def.variables, hasAction: Boolean(def.nl.action),
      locales: Object.fromEntries((["nl", "en"] as const).map((l) => {
        const o = overrides.find((x) => x.locale === l);
        return [l, { default: { subject: def[l].subject, body: def[l].body }, current: o ? { subject: o.subject, body: o.bodyText } : null, updatedAt: o?.updatedAt ?? null }];
      })),
    });
  }),
);

const editInput = z.object({ subject: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(10_000) });
function checkPlaceholders(key: string, text: string) {
  const allowed = new Set(EMAIL_TEMPLATES[key]!.variables);
  const unknown = [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]!).filter((v) => !allowed.has(v));
  if (unknown.length) throw badRequest(`Unknown placeholder(s): ${[...new Set(unknown)].map((v) => `{{${v}}}`).join(", ")}. Available: ${[...allowed].map((v) => `{{${v}}}`).join(", ")}`);
  if (/<\s*script/i.test(text)) throw badRequest("Scripts are not allowed");
}

adminEmailTemplatesRouter.put(
  "/:key/:locale",
  requirePermission("email_templates.edit"),
  ah(async (req, res) => {
    const key = String(req.params.key);
    const locale = req.params.locale === "en" ? "en" : "nl";
    if (!EMAIL_TEMPLATES[key]) throw notFound("Template");
    const b = parseBody(editInput, req);
    checkPlaceholders(key, `${b.subject}\n${b.body}`);
    const template = await prisma.emailTemplate.upsert({ where: { key }, create: { key, variables: EMAIL_TEMPLATES[key]!.variables }, update: {} });
    await prisma.emailTemplateTranslation.upsert({
      where: { templateId_locale: { templateId: template.id, locale } },
      create: { templateId: template.id, locale, subject: b.subject, bodyText: b.body, bodyHtml: "", updatedBy: req.auth!.user.id },
      update: { subject: b.subject, bodyText: b.body, bodyHtml: "", updatedBy: req.auth!.user.id },
    });
    await audit(req, "email_template.update", "email_template", template.id, { key, locale });
    res.json({ ok: true });
  }),
);

adminEmailTemplatesRouter.delete(
  "/:key/:locale",
  requirePermission("email_templates.edit"),
  ah(async (req, res) => {
    const key = String(req.params.key);
    await prisma.emailTemplateTranslation.deleteMany({ where: { locale: req.params.locale === "en" ? "en" : "nl", template: { key } } });
    await audit(req, "email_template.reset", "email_template", key, { locale: req.params.locale });
    res.status(204).end();
  }),
);

/** Preview (optionally of unsaved text) with sample values; or send it as a test to the signed-in user. */
adminEmailTemplatesRouter.post(
  "/:key/:locale/preview",
  requirePermission("email_templates.view"),
  ah(async (req, res) => {
    const key = String(req.params.key);
    const locale = req.params.locale === "en" ? "en" : "nl";
    const def = EMAIL_TEMPLATES[key];
    if (!def) throw notFound("Template");
    const b = parseBody(editInput.partial().extend({ sendTest: z.boolean().default(false) }), req);
    const draft = b.subject && b.body ? { subject: b.subject, bodyText: b.body } : undefined;
    if (draft) checkPlaceholders(key, `${draft.subject}\n${draft.bodyText}`);
    const vars = Object.fromEntries(def.variables.map((v) => [v, sample(v)]));
    const rendered = await renderEmail(key, locale, vars, draft);
    if (b.sendTest) {
      if (draft) throw badRequest("Save the template before sending a test");
      await queueEmail({ to: req.auth!.user.email, templateKey: key, locale, vars, relatedType: "test" });
    }
    res.json(rendered);
  }),
);

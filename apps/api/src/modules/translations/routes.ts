// UI strings (buttons, labels, messages) per locale, with default-language fallback
// and missing-translation reporting (docs/05 §2-3).
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest } from "../../core/errors.js";
import { parseBody, parseQuery } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { defaultLocale, enabledLocales } from "../languages/service.js";

export async function stringBundle(locale: string) {
  const fallback = await defaultLocale();
  const rows = await prisma.translationString.findMany({ where: { locale: { in: [locale, fallback] } } });
  const out: Record<string, string> = {};
  for (const r of rows.filter((r) => r.locale === fallback)) out[`${r.namespace}.${r.key}`] = r.value;
  for (const r of rows.filter((r) => r.locale === locale && r.value)) out[`${r.namespace}.${r.key}`] = r.value;
  return out;
}

export const adminTranslationsRouter = Router();

/** Side-by-side matrix: one row per key, one column per locale. */
adminTranslationsRouter.get(
  "/strings",
  requirePermission("translations.view"),
  ah(async (req, res) => {
    const { namespace, q, missing } = parseQuery(
      z.object({ namespace: z.string().max(40).optional(), q: z.string().max(100).optional(), missing: z.enum(["1"]).optional() }),
      req,
    );
    const locales = await enabledLocales();
    const rows = await prisma.translationString.findMany({
      where: { ...(namespace ? { namespace } : {}) },
      orderBy: [{ namespace: "asc" }, { key: "asc" }],
    });
    const byKey = new Map<string, { namespace: string; key: string; values: Record<string, string> }>();
    for (const r of rows) {
      const id = `${r.namespace}.${r.key}`;
      const entry = byKey.get(id) ?? { namespace: r.namespace, key: r.key, values: {} };
      entry.values[r.locale] = r.value;
      byKey.set(id, entry);
    }
    let items = [...byKey.values()];
    if (q) {
      const needle = q.toLowerCase();
      items = items.filter((i) => i.key.toLowerCase().includes(needle) || Object.values(i.values).some((v) => v.toLowerCase().includes(needle)));
    }
    if (missing) items = items.filter((i) => locales.some((l) => !i.values[l]));
    const completeness = Object.fromEntries(
      locales.map((l) => [l, byKey.size ? Math.round(([...byKey.values()].filter((i) => i.values[l]).length / byKey.size) * 100) : 100]),
    );
    const namespaces = [...new Set(rows.map((r) => r.namespace))];
    res.json({ locales, namespaces, completeness, items });
  }),
);

adminTranslationsRouter.put(
  "/strings",
  requirePermission("translations.edit"),
  ah(async (req, res) => {
    const { namespace, key, locale, value } = parseBody(
      z.object({
        namespace: z.string().regex(/^[a-z_]+$/).max(40),
        key: z.string().regex(/^[a-zA-Z0-9_.]+$/).max(120),
        locale: z.string().max(10),
        value: z.string().max(2000),
      }),
      req,
    );
    if (!(await enabledLocales(true)).includes(locale)) throw badRequest("Unknown language");
    // Only existing keys can be translated; keys are defined by the application.
    const exists = await prisma.translationString.findFirst({ where: { namespace, key } });
    if (!exists) throw badRequest("Unknown translation key");
    const saved = await prisma.translationString.upsert({
      where: { namespace_key_locale: { namespace, key, locale } },
      create: { namespace, key, locale, value, updatedBy: req.auth!.user.id },
      update: { value, updatedBy: req.auth!.user.id },
    });
    await audit(req, "translation.update", "translation_string", `${namespace}.${key}:${locale}`, { value });
    res.json(saved);
  }),
);

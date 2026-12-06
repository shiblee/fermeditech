import { Router } from "express";
import { z } from "zod";
import { FLAT_SLUG_PATTERN, slugify } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { AppError, ah, badRequest, conflict, notFound } from "../../core/errors.js";
import { parseBody, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { enabledLocales } from "../languages/service.js";
import { freeSlug } from "../../core/slug.js";
import { accountInput, assertLogo, logosFor, saveAccount } from "./manufacturers.js";

export const adminCategoriesRouter = Router();
export const adminManufacturersRouter = Router();
export const adminAttributesRouter = Router();

const localized = (max: number) => z.record(z.string(), z.string().trim().max(max));

// ───── Categories ─────

const categoryInput = z.object({
  isActive: z.boolean().default(true),
  translations: z.record(
    z.string(),
    z.object({
      name: z.string().trim().min(1).max(120),
      slug: z.string().trim().max(120).regex(FLAT_SLUG_PATTERN, "Use lower-case letters, numbers and hyphens").or(z.literal("")).default(""), // managed by the server
      seo: z.object({ title: z.string().trim().max(70).default(""), description: z.string().trim().max(170).default("") }).default({ title: "", description: "" }), // managed by the server
    }),
  ),
});

adminCategoriesRouter.get(
  "/",
  requirePermission("categories.view"),
  ah(async (_req, res) => {
    const rows = await prisma.category.findMany({ include: { translations: true, _count: { select: { products: true } } } });
    res.json({
      locales: await enabledLocales(),
      items: rows.map((c) => ({
        id: c.id, isActive: c.isActive, productCount: c._count.products,
        translations: Object.fromEntries(c.translations.map((t) => [t.locale, { name: t.name, slug: t.slug, seo: { title: "", description: "", ...((t.seo ?? {}) as object) } }])),
      })).sort((x, y) => (x.translations.nl?.name ?? "").localeCompare(y.translations.nl?.name ?? "", "nl")),
    });
  }),
);

async function saveCategory(id: string | null, input: z.infer<typeof categoryInput>) {
  const locales = await enabledLocales(true);
  if (!Object.keys(input.translations).length) throw badRequest("Enter at least one language");
  for (const l of Object.keys(input.translations)) if (!locales.includes(l)) throw badRequest(`Unknown language ${l}`);
  return prisma.$transaction(async (tx) => {
    const c = id
      ? await tx.category.update({ where: { id }, data: { isActive: input.isActive } })
      : await tx.category.create({ data: { isActive: input.isActive } });
    for (const [locale, t] of Object.entries(input.translations)) {
      if (!t.slug) {
        const current = await tx.categoryTranslation.findUnique({ where: { categoryId_locale: { categoryId: c.id, locale } } });
        t.slug = current?.slug ?? (await freeSlug(t.name, async (s) => Boolean(await tx.categoryTranslation.findFirst({ where: { locale, slug: s, NOT: { categoryId: c.id } } }))));
      }
      await tx.categoryTranslation.upsert({
        where: { categoryId_locale: { categoryId: c.id, locale } },
        create: { categoryId: c.id, locale, name: t.name, slug: t.slug, seo: t.seo },
        update: { name: t.name, slug: t.slug, seo: t.seo },
      });
    }
    return c;
  });
}

adminCategoriesRouter.post(
  "/",
  requirePermission("categories.create"),
  ah(async (req, res) => {
    const input = categoryInput.parse(req.body);
    const c = await saveCategory(null, input);
    await audit(req, "category.create", "category", c.id, input);
    res.status(201).json({ id: c.id });
  }),
);

adminCategoriesRouter.put(
  "/:id",
  requirePermission("categories.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const input = categoryInput.parse(req.body);
    if (!(await prisma.category.findUnique({ where: { id } }))) throw notFound("Category");
    await saveCategory(id, input);
    await audit(req, "category.update", "category", id, input);
    res.json({ ok: true });
  }),
);

// ───── Manufacturers ─────
// Our manufacturers are our partners (D50): a logo for the website's partner strip and a sign-in account.

const manufacturerInput = z.object({
  name: z.string().trim().min(1).max(120),
  isActive: z.boolean().default(true),
  logoId: z.uuid().nullable().default(null),
  showLogo: z.boolean().default(false),
  ...accountInput,
});
type ManufacturerInput = z.infer<typeof manufacturerInput>;

async function checkManufacturer(input: ManufacturerInput) {
  if (input.logoId) await assertLogo(input.logoId);
  if (input.showLogo && !input.logoId) throw new AppError(400, "VALIDATION_ERROR", "Upload a logo to show it on the website", [{ path: "logoId", message: "Upload a logo to show it on the website" }]);
}
const manufacturerData = (input: ManufacturerInput) => ({
  name: input.name, slug: slugify(input.name), isActive: input.isActive,
  logoId: input.logoId, showLogo: input.showLogo,
});
// Never the password: only whether one was set.
const auditData = ({ password, ...rest }: ManufacturerInput) => ({ ...rest, passwordChanged: Boolean(password) });

adminManufacturersRouter.get(
  "/",
  requirePermission("manufacturers.view"),
  ah(async (_req, res) => {
    const rows = await prisma.manufacturer.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { products: true } }, user: { select: { email: true, isActive: true, lastLoginAt: true } } },
    });
    const logos = await logosFor(rows);
    res.json({
      items: rows.map((m) => ({
        id: m.id, name: m.name, isActive: m.isActive, productCount: m._count.products,
        logoId: m.logoId, logo: logos.has(m.id) ? { small: logos.get(m.id)!.small } : null,
        showLogo: m.showLogo,
        account: m.user ? { email: m.user.email, canSignIn: m.user.isActive, lastLoginAt: m.user.lastLoginAt } : null,
      })),
    });
  }),
);

adminManufacturersRouter.post(
  "/",
  requirePermission("manufacturers.create"),
  ah(async (req, res) => {
    const input = parseBody(manufacturerInput, req);
    await checkManufacturer(input);
    const m = await prisma.$transaction(async (tx) => {
      const created = await tx.manufacturer.create({ data: manufacturerData(input) });
      await saveAccount(tx, created.id, input);
      return created;
    });
    await audit(req, "manufacturer.create", "manufacturer", m.id, auditData(input));
    res.status(201).json({ id: m.id });
  }),
);

adminManufacturersRouter.put(
  "/:id",
  requirePermission("manufacturers.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const input = parseBody(manufacturerInput, req);
    await checkManufacturer(input);
    if (!(await prisma.manufacturer.findUnique({ where: { id } }))) throw notFound("Manufacturer");
    await prisma.$transaction(async (tx) => {
      await tx.manufacturer.update({ where: { id }, data: manufacturerData(input) });
      await saveAccount(tx, id, input);
    });
    await audit(req, "manufacturer.update", "manufacturer", id, auditData(input));
    res.json({ ok: true });
  }),
);

// ───── Attributes (specification definitions) ─────

/** Specification order everywhere: by group, then alphabetically by label. */
export const byGroupAndLabel = (locale: string) => (a: { group: string; labels: unknown }, b: { group: string; labels: unknown }) => {
  const label = (x: { labels: unknown }) => ((x.labels ?? {}) as Record<string, string>)[locale] || Object.values((x.labels ?? {}) as Record<string, string>)[0] || "";
  return a.group.localeCompare(b.group) || label(a).localeCompare(label(b), locale);
};

/** A unique internal key such as "battery_capacity", made from a label. */
async function attributeKey(label: string) {
  const root = (`${slugify(label).replace(/-/g, "_")}`.replace(/^([^a-z])/, "spec_$1") || "spec").slice(0, 36);
  let key = root;
  for (let n = 2; await prisma.productAttribute.findUnique({ where: { key } }); n++) key = `${root}_${n}`;
  return key;
}

const attributeInput = z.object({
  dataType: z.enum(["NUMBER", "TEXT", "BOOLEAN"]),
  unit: z.string().trim().max(12).nullable().default(null).transform((v) => v || null),
  group: z.enum(["general", "dimensions", "power", "oxygen", "battery", "compliance"]),
  isFilterable: z.boolean().default(false),
  labels: localized(80).refine((l) => Object.values(l).some(Boolean), "Enter a label"),
});

adminAttributesRouter.get(
  "/",
  requirePermission("attributes.view"),
  ah(async (_req, res) => {
    const rows = await prisma.productAttribute.findMany({ include: { _count: { select: { values: true } } } });
    res.json({ items: rows.sort(byGroupAndLabel("en")).map(({ key: _key, _count, ...a }) => ({ ...a, usage: _count.values })) });
  }),
);

adminAttributesRouter.post(
  "/",
  requirePermission("attributes.create"),
  ah(async (req, res) => {
    const input = parseBody(attributeInput, req);
    // The key is internal: made once from the English (or first) label and never changed, so saved values keep working.
    const key = await attributeKey(input.labels.en || Object.values(input.labels).find(Boolean)!);
    const a = await prisma.productAttribute.create({ data: { ...input, key } });
    await audit(req, "attribute.create", "attribute", a.id, input);
    res.status(201).json({ id: a.id });
  }),
);

adminAttributesRouter.put(
  "/:id",
  requirePermission("attributes.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const input = parseBody(attributeInput, req);
    const cur = await prisma.productAttribute.findUnique({ where: { id }, include: { _count: { select: { values: true } } } });
    if (!cur) throw notFound("Specification");
    if (cur._count.values && cur.dataType !== input.dataType) throw conflict("The type cannot change while products use this specification");
    await prisma.productAttribute.update({ where: { id }, data: input });
    await audit(req, "attribute.update", "attribute", id, input);
    res.json({ ok: true });
  }),
);


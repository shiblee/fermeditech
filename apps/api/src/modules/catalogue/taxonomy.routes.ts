import { Router } from "express";
import { z } from "zod";
import { FLAT_SLUG_PATTERN, slugify } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { ah, badRequest, conflict, notFound } from "../../core/errors.js";
import { parseBody, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { enabledLocales } from "../languages/service.js";

export const adminCategoriesRouter = Router();
export const adminManufacturersRouter = Router();
export const adminAttributesRouter = Router();

const localized = (max: number) => z.record(z.string(), z.string().trim().max(max));

// ───── Categories ─────

const categoryInput = z.object({
  parentId: z.uuid().nullable().default(null),
  sortOrder: z.number().int().min(0).max(10000).default(0),
  isVisible: z.boolean().default(true),
  translations: z.record(
    z.string(),
    z.object({
      name: z.string().trim().min(1).max(120),
      slug: z.string().trim().min(1).max(120).regex(FLAT_SLUG_PATTERN, "Use lower-case letters, numbers and hyphens"),
      description: z.string().trim().max(1000).default(""),
      seo: z.object({ title: z.string().trim().max(70).default(""), description: z.string().trim().max(170).default("") }).default({ title: "", description: "" }),
    }),
  ),
});

adminCategoriesRouter.get(
  "/",
  requirePermission("categories.view"),
  ah(async (_req, res) => {
    const rows = await prisma.category.findMany({
      orderBy: [{ sortOrder: "asc" }],
      include: { translations: true, _count: { select: { products: { where: { deletedAt: null } } } } },
    });
    res.json({
      locales: await enabledLocales(),
      items: rows.map((c) => ({
        id: c.id, parentId: c.parentId, sortOrder: c.sortOrder, isVisible: c.isVisible, productCount: c._count.products,
        translations: Object.fromEntries(c.translations.map((t) => [t.locale, { name: t.name, slug: t.slug, description: t.description ?? "", seo: t.seo ?? { title: "", description: "" } }])),
      })),
    });
  }),
);

async function saveCategory(id: string | null, input: z.infer<typeof categoryInput>) {
  const locales = await enabledLocales(true);
  if (!Object.keys(input.translations).length) throw badRequest("Enter at least one language");
  for (const l of Object.keys(input.translations)) if (!locales.includes(l)) throw badRequest(`Unknown language ${l}`);
  if (id && input.parentId === id) throw badRequest("A category cannot be its own parent");
  return prisma.$transaction(async (tx) => {
    const c = id
      ? await tx.category.update({ where: { id }, data: { parentId: input.parentId, sortOrder: input.sortOrder, isVisible: input.isVisible } })
      : await tx.category.create({ data: { parentId: input.parentId, sortOrder: input.sortOrder, isVisible: input.isVisible } });
    for (const [locale, t] of Object.entries(input.translations)) {
      await tx.categoryTranslation.upsert({
        where: { categoryId_locale: { categoryId: c.id, locale } },
        create: { categoryId: c.id, locale, name: t.name, slug: t.slug, description: t.description || null, seo: t.seo },
        update: { name: t.name, slug: t.slug, description: t.description || null, seo: t.seo },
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

adminCategoriesRouter.delete(
  "/:id",
  requirePermission("categories.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const [products, children, menu] = await Promise.all([
      prisma.product.count({ where: { categoryId: id } }),
      prisma.category.count({ where: { parentId: id } }),
      prisma.menuItem.count({ where: { categoryId: id } }),
    ]);
    if (products || children || menu) throw conflict(`This category is still used by ${products} product(s), ${children} sub-categor(ies) and ${menu} menu item(s).`);
    await prisma.category.delete({ where: { id } });
    await audit(req, "category.delete", "category", id);
    res.status(204).end();
  }),
);

// ───── Manufacturers ─────

const manufacturerInput = z.object({
  name: z.string().trim().min(1).max(120),
  website: z.union([z.literal(""), z.url().refine((u) => u.startsWith("https://"), "Must start with https://")]).default(""),
  description: localized(1000).default({}),
});

adminManufacturersRouter.get(
  "/",
  requirePermission("manufacturers.view"),
  ah(async (_req, res) => {
    const rows = await prisma.manufacturer.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { products: { where: { deletedAt: null } }, users: { where: { deletedAt: null } } } } } });
    res.json({ items: rows.map((m) => ({
      id: m.id, name: m.name, slug: m.slug, website: m.website ?? "", description: m.description ?? {}, productCount: m._count.products,
      accountCount: m._count.users, notificationEmail: m.notificationEmail ?? "", notifyLocale: m.notifyLocale, weeklyDigest: m.weeklyDigest,
    })) });
  }),
);

adminManufacturersRouter.post(
  "/",
  requirePermission("manufacturers.create"),
  ah(async (req, res) => {
    const input = parseBody(manufacturerInput, req);
    const m = await prisma.manufacturer.create({ data: { name: input.name, slug: slugify(input.name), website: input.website || null, description: input.description } });
    await audit(req, "manufacturer.create", "manufacturer", m.id, input);
    res.status(201).json({ id: m.id });
  }),
);

adminManufacturersRouter.put(
  "/:id",
  requirePermission("manufacturers.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const input = parseBody(manufacturerInput, req);
    await prisma.manufacturer.update({ where: { id }, data: { name: input.name, slug: slugify(input.name), website: input.website || null, description: input.description } });
    await audit(req, "manufacturer.update", "manufacturer", id, input);
    res.json({ ok: true });
  }),
);

adminManufacturersRouter.delete(
  "/:id",
  requirePermission("manufacturers.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const n = await prisma.product.count({ where: { manufacturerId: id } });
    if (n) throw conflict(`This manufacturer is used by ${n} product(s).`);
    const accounts = await prisma.user.count({ where: { manufacturerId: id } });
    if (accounts) throw conflict(`This manufacturer has ${accounts} portal account(s) and cannot be deleted. Deactivate the accounts instead.`);
    await prisma.manufacturer.delete({ where: { id } });
    await audit(req, "manufacturer.delete", "manufacturer", id);
    res.status(204).end();
  }),
);

// ───── Attributes (specification definitions) ─────

const attributeInput = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,40}$/, "Use lower-case letters, numbers and _"),
  dataType: z.enum(["NUMBER", "TEXT", "BOOLEAN"]),
  unit: z.string().trim().max(12).nullable().default(null).transform((v) => v || null),
  group: z.enum(["general", "dimensions", "power", "oxygen", "battery", "compliance"]),
  isFilterable: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(10000).default(0),
  labels: localized(80).refine((l) => Object.values(l).some(Boolean), "Enter a label"),
});

adminAttributesRouter.get(
  "/",
  requirePermission("attributes.view"),
  ah(async (_req, res) => {
    const rows = await prisma.productAttribute.findMany({ orderBy: [{ group: "asc" }, { sortOrder: "asc" }], include: { _count: { select: { values: true } } } });
    res.json({ items: rows.map((a) => ({ ...a, usage: a._count.values })) });
  }),
);

adminAttributesRouter.post(
  "/",
  requirePermission("attributes.create"),
  ah(async (req, res) => {
    const input = parseBody(attributeInput, req);
    const a = await prisma.productAttribute.create({ data: input });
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

adminAttributesRouter.delete(
  "/:id",
  requirePermission("attributes.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const n = await prisma.productAttributeValue.count({ where: { attributeId: id } });
    if (n) throw conflict(`${n} product(s) have a value for this specification.`);
    await prisma.productAttribute.delete({ where: { id } });
    await audit(req, "attribute.delete", "attribute", id);
    res.status(204).end();
  }),
);

import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { assertCan, requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { enabledLocales } from "../languages/service.js";
import {
  AVAILABILITY, RELATION_TYPES, currentFile, mediaUrls, productCompleteness, productCoreInput, productPath,
  productTranslationInput, translationData,
} from "./service.js";
import { csvToRows } from "./csv.js";
import { freeSlug } from "../../core/slug.js";

export const adminProductsRouter = Router();

const localeParam = async (v: unknown) => {
  if (typeof v !== "string" || !(await enabledLocales(true)).includes(v)) throw badRequest("Unknown language");
  return v;
};

/** A filter that takes several values, sent comma-separated (?categoryId=a,b). */
const many = <T extends string>(item: z.ZodType<T, string>) => z.string().optional().transform((v) => (v ? v.split(",").filter(Boolean) : [])).pipe(z.array(item));

const listQuery = pagination.extend({
  categoryId: many(z.uuid()),
  manufacturerId: many(z.uuid()),
  active: many(z.enum(["1", "0"])),
  listing: many(z.enum(["catalogue", "service"])),
});
type Facet = "category" | "manufacturer" | "active" | "listing";

adminProductsRouter.get(
  "/",
  requirePermission("products.view"),
  ah(async (req, res) => {
    const f = parseQuery(listQuery, req);
    // Each dropdown's counts apply every other filter, so the numbers show what picking that option would add.
    const whereWithout = (skip?: Facet) => ({
      ...(skip !== "category" && f.categoryId.length ? { categoryId: { in: f.categoryId } } : {}),
      ...(skip !== "manufacturer" && f.manufacturerId.length ? { manufacturerId: { in: f.manufacturerId } } : {}),
      ...(skip !== "active" && f.active.length === 1 ? { isActive: f.active[0] === "1" } : {}),
      ...(skip !== "listing" && f.listing.length === 1 ? { isCatalogueListed: f.listing[0] === "catalogue" } : {}),
      ...(f.q
        ? {
            OR: [
              { modelNumber: { contains: f.q, mode: "insensitive" as const } },
              { sku: { contains: f.q, mode: "insensitive" as const } },
              { translations: { some: { name: { contains: f.q, mode: "insensitive" as const } } } },
              { manufacturer: { name: { contains: f.q, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    });
    const where = whereWithout();
    const [byCategory, byManufacturer, byActive, byListing] = await Promise.all([
      prisma.product.groupBy({ by: ["categoryId"], where: whereWithout("category"), _count: { _all: true } }),
      prisma.product.groupBy({ by: ["manufacturerId"], where: whereWithout("manufacturer"), _count: { _all: true } }),
      prisma.product.groupBy({ by: ["isActive"], where: whereWithout("active"), _count: { _all: true } }),
      prisma.product.groupBy({ by: ["isCatalogueListed"], where: whereWithout("listing"), _count: { _all: true } }),
    ]);
    const facets = {
      categoryId: Object.fromEntries(byCategory.map((g) => [g.categoryId, g._count._all])),
      manufacturerId: Object.fromEntries(byManufacturer.map((g) => [g.manufacturerId, g._count._all])),
      active: Object.fromEntries(byActive.map((g) => [g.isActive ? "1" : "0", g._count._all])),
      listing: Object.fromEntries(byListing.map((g) => [g.isCatalogueListed ? "catalogue" : "service", g._count._all])),
    };
    const [total, rows, locales] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        orderBy: [{ createdAt: "asc" }],
        skip: (f.page - 1) * f.pageSize,
        take: f.pageSize,
        include: {
          manufacturer: true,
          category: { include: { translations: true } },
          translations: true,
          images: { where: { isPrimary: true }, include: {} },
          _count: { select: { documents: true, inventoryUnits: true } },
        },
      }),
      enabledLocales(),
    ]);
    const mediaIds = rows.flatMap((r) => r.images.map((i) => i.mediaId));
    const media = new Map((await prisma.media.findMany({ where: { id: { in: mediaIds } } })).map((m) => [m.id, m]));
    res.json({
      ...paged(
        rows.map((p) => {
          const img = p.images[0] ? media.get(p.images[0].mediaId) : undefined;
          return {
            id: p.id,
            manufacturer: p.manufacturer.name,
            category: p.category.translations.find((t) => t.locale === "nl")?.name ?? "",
            modelNumber: p.modelNumber,
            sku: p.sku,
            availability: p.availability,
            saleEnabled: p.saleEnabled,
            rentalEnabled: p.rentalEnabled,
            isFeatured: p.isFeatured,
            isCatalogueListed: p.isCatalogueListed,
            isActive: p.isActive,
            documents: p._count.documents,
            units: p._count.inventoryUnits,
            image: img ? mediaUrls(img, "nl").small : null,
            translations: Object.fromEntries(
              locales.map((l) => {
                const t = p.translations.find((x) => x.locale === l);
                return [l, t ? { name: t.name } : null];
              }),
            ),
          };
        }),
        total, f.page, f.pageSize,
      ),
      locales,
      facets,
    });
  }),
);

adminProductsRouter.post(
  "/",
  requirePermission("products.create"),
  ah(async (req, res) => {
    const body = parseBody(z.object({ manufacturerId: z.uuid(), categoryId: z.uuid(), locale: z.string(), name: z.string().trim().min(1).max(160) }), req);
    await localeParam(body.locale);
    const slug = await freeSlug(body.name, async (s) => Boolean(await prisma.productTranslation.findUnique({ where: { locale_slug: { locale: body.locale, slug: s } } })));
    const p = await prisma.product.create({
      data: {
        manufacturerId: body.manufacturerId, categoryId: body.categoryId,
        translations: { create: { locale: body.locale, name: body.name, slug, seo: {}, updatedBy: req.auth!.user.id } },
      },
    });
    await audit(req, "product.create", "product", p.id, body);
    res.status(201).json({ id: p.id });
  }),
);

adminProductsRouter.get(
  "/:id",
  requirePermission("products.view"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const p = await prisma.product.findUnique({
      where: { id },
      include: {
        translations: true,
        images: { orderBy: { sortOrder: "asc" } },
        documents: { orderBy: { sortOrder: "asc" }, include: { document: { include: { versions: { include: { media: true }, orderBy: { version: "desc" } } } } } },
        attributes: true,
        relatedFrom: { include: { to: { include: { translations: true, manufacturer: true } } } },
      },
    });
    if (!p) throw notFound("Product");
    const media = new Map((await prisma.media.findMany({ where: { id: { in: p.images.map((i) => i.mediaId) } } })).map((m) => [m.id, m]));
    const hasImage = p.images.length > 0;
    res.json({
      ...p,
      locales: await enabledLocales(),
      images: p.images.map((i) => ({ mediaId: i.mediaId, isPrimary: i.isPrimary, ...(media.get(i.mediaId) ? mediaUrls(media.get(i.mediaId)!, "nl") : {}), altText: media.get(i.mediaId)?.altText ?? {} })),
      documents: p.documents.map((d) => ({ documentId: d.documentId, type: d.document.type, title: d.document.title, locale: d.document.locale, status: d.document.status, file: currentFile(d.document), versions: d.document.versions.length })),
      attributes: p.attributes.map((a) => ({ ...a, valueNumber: a.valueNumber === null ? null : Number(a.valueNumber) })),
      related: p.relatedFrom.map((r) => ({ productId: r.toId, type: r.type, name: r.to.translations.find((t) => t.locale === "nl")?.name ?? r.to.translations[0]?.name ?? "", manufacturer: r.to.manufacturer.name })),
      translations: Object.fromEntries(
        p.translations.map((t) => [t.locale, { ...t, isLive: p.isActive && p.isCatalogueListed, path: productPath(t.locale, t.slug), completeness: productCompleteness(t, hasImage) }]),
      ),
    });
  }),
);

/** Language-neutral fields. Translators (products.edit only) cannot change these (docs/04 note 1). */
adminProductsRouter.put(
  "/:id",
  requirePermission("products.manage"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const body = productCoreInput.parse(req.body);
    const before = await prisma.product.findUnique({ where: { id } });
    if (!before) throw notFound("Product");
    await prisma.product.update({ where: { id }, data: body });
    await audit(req, "product.update", "product", id, { before, after: body });
    res.json({ ok: true });
  }),
);

adminProductsRouter.put(
  "/:id/translations/:locale",
  requirePermission("products.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locale = await localeParam(req.params.locale);
    const body = productTranslationInput.parse(req.body);
    const existing = await prisma.productTranslation.findUnique({ where: { productId_locale: { productId: id, locale } }, include: { product: true } });
    if (!body.slug) {
      body.slug = existing?.slug ?? (await freeSlug(body.name, async (s) => Boolean(await prisma.productTranslation.findFirst({ where: { locale, slug: s, NOT: { productId: id } } }))));
    }
    const clash = await prisma.productTranslation.findUnique({ where: { locale_slug: { locale, slug: body.slug } } });
    if (clash && clash.productId !== id) throw conflict(`The address ${productPath(locale, body.slug)} is already used by another product`);
    const data = { ...translationData(body), updatedBy: req.auth!.user.id };
    const t = await prisma.productTranslation.upsert({
      where: { productId_locale: { productId: id, locale } },
      create: { ...data, productId: id, locale },
      update: data,
    });
    await audit(req, existing ? "product_translation.update" : "product_translation.create", "product_translation", t.id, { locale, name: body.name, slug: body.slug });
    res.json({ ok: true });
  }),
);

adminProductsRouter.put(
  "/:id/images",
  requirePermission("products.manage"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { images } = parseBody(z.object({ images: z.array(z.object({ mediaId: z.uuid(), isPrimary: z.boolean() })).max(30) }), req);
    const ids = images.map((i) => i.mediaId);
    const found = await prisma.media.count({ where: { id: { in: ids }, deletedAt: null, mimeType: { startsWith: "image/" }, visibility: "PUBLIC" } });
    if (found !== new Set(ids).size) throw badRequest("Every image must be a public image from the media library");
    if (images.length && images.filter((i) => i.isPrimary).length !== 1) throw badRequest("Choose exactly one main image");
    await prisma.$transaction([
      prisma.productImage.deleteMany({ where: { productId: id } }),
      prisma.productImage.createMany({ data: images.map((i, n) => ({ productId: id, mediaId: i.mediaId, isPrimary: i.isPrimary, sortOrder: n })) }),
    ]);
    await audit(req, "product.images", "product", id, { images });
    res.json({ ok: true });
  }),
);

adminProductsRouter.put(
  "/:id/documents",
  requirePermission("products.manage"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { documentIds } = parseBody(z.object({ documentIds: z.array(z.uuid()).max(30) }), req);
    if ((await prisma.document.count({ where: { id: { in: documentIds } } })) !== new Set(documentIds).size) throw badRequest("Unknown document");
    await prisma.$transaction([
      prisma.productDocument.deleteMany({ where: { productId: id } }),
      prisma.productDocument.createMany({ data: documentIds.map((documentId, n) => ({ productId: id, documentId, sortOrder: n })) }),
    ]);
    await audit(req, "product.documents", "product", id, { documentIds });
    res.json({ ok: true });
  }),
);

/** Specifications: every value that is set is shown on the website. */
adminProductsRouter.put(
  "/:id/specs",
  requirePermission("products.manage"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { specs } = parseBody(
      z.object({
        specs: z.array(z.object({
          attributeId: z.uuid(),
          value: z.union([z.string().trim().max(200), z.number(), z.boolean()]),
        })).max(80),
      }),
      req,
    );
    const attrs = new Map((await prisma.productAttribute.findMany()).map((a) => [a.id, a]));
    const rows = specs.map((s) => {
      const a = attrs.get(s.attributeId);
      if (!a) throw badRequest("Unknown specification");
      const base = { productId: id, attributeId: a.id };
      if (a.dataType === "NUMBER") {
        const n = typeof s.value === "number" ? s.value : Number(String(s.value).replace(",", "."));
        if (!Number.isFinite(n)) throw badRequest(`"${a.key}" must be a number`);
        return { ...base, valueNumber: n };
      }
      if (a.dataType === "BOOLEAN") return { ...base, valueBool: s.value === true || s.value === "true" };
      return { ...base, valueText: String(s.value) };
    });
    await prisma.$transaction([
      prisma.productAttributeValue.deleteMany({ where: { productId: id } }),
      prisma.productAttributeValue.createMany({ data: rows }),
    ]);
    await audit(req, "product.specs", "product", id, { count: rows.length });
    res.json({ ok: true });
  }),
);

adminProductsRouter.put(
  "/:id/related",
  requirePermission("products.manage"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { related } = parseBody(z.object({ related: z.array(z.object({ productId: z.uuid(), type: z.enum(RELATION_TYPES) })).max(30) }), req);
    if (related.some((r) => r.productId === id)) throw badRequest("A product cannot be related to itself");
    await prisma.$transaction([
      prisma.productRelationship.deleteMany({ where: { fromId: id } }),
      prisma.productRelationship.createMany({ data: related.map((r) => ({ fromId: id, toId: r.productId, type: r.type })), skipDuplicates: true }),
    ]);
    await audit(req, "product.related", "product", id, { related });
    res.json({ ok: true });
  }),
);

/** Activate or deactivate products (used by the product page's Status card). */
adminProductsRouter.post(
  "/bulk",
  requirePermission("products.edit"),
  ah(async (req, res) => {
    const body = parseBody(z.object({ action: z.literal("active"), ids: z.array(z.uuid()).min(1).max(200), value: z.boolean() }), req);
    assertCan(req, "products.manage");
    const r = await prisma.product.updateMany({ where: { id: { in: body.ids } }, data: { isActive: body.value } });
    await audit(req, "product.bulk_active", "product", body.ids.join(","), { value: body.value, updated: r.count });
    res.json({ updated: r.count, skipped: body.ids.length - r.count });
  }),
);

// ───── CSV import (spec §8.5) ─────

const CSV_COLUMNS = [
  "sku", "manufacturer", "category_slug_nl", "model_number", "availability", "sale_enabled", "rental_enabled",
  "maintenance_enabled", "catalogue_listed", "name_nl", "slug_nl", "short_description_nl", "name_en", "slug_en", "short_description_en",
] as const;

adminProductsRouter.post(
  "/import",
  requirePermission("products.import"),
  ah(async (req, res) => {
    const { csv, dryRun } = parseBody(z.object({ csv: z.string().min(1).max(2_000_000), dryRun: z.boolean().default(true) }), req);
    const rows = csvToRows(csv);
    if (!rows.length) throw badRequest("The file contains no rows");
    const missingCols = CSV_COLUMNS.filter((c) => !(c in rows[0]!));
    if (missingCols.length) throw badRequest(`Missing columns: ${missingCols.join(", ")}`);
    const [manufacturers, categories] = await Promise.all([
      prisma.manufacturer.findMany(),
      prisma.categoryTranslation.findMany({ where: { locale: "nl" } }),
    ]);
    const bool = (v: string) => /^(true|1|yes|ja)$/i.test(v.trim());
    const plan: { row: number; sku: string; action: "create" | "update" | "error"; error?: string }[] = [];
    const ops: (() => Promise<unknown>)[] = [];
    for (const [i, r] of rows.entries()) {
      const rowNo = i + 2;
      const sku = r.sku?.trim();
      const m = manufacturers.find((x) => x.name.toLowerCase() === r.manufacturer?.trim().toLowerCase());
      const c = categories.find((x) => x.slug === r.category_slug_nl?.trim());
      const availability = r.availability?.trim() as (typeof AVAILABILITY)[number];
      const err = !sku ? "SKU is required" : !m ? `Unknown manufacturer "${r.manufacturer}"` : !c ? `Unknown category "${r.category_slug_nl}"` : !AVAILABILITY.includes(availability) ? `Invalid availability "${r.availability}"` : !r.name_nl || !r.slug_nl ? "name_nl and slug_nl are required" : null;
      if (err) {
        plan.push({ row: rowNo, sku: sku ?? "", action: "error", error: err });
        continue;
      }
      const existing = await prisma.product.findUnique({ where: { sku } });
      plan.push({ row: rowNo, sku: sku!, action: existing ? "update" : "create" });
      const core = {
        manufacturerId: m!.id, categoryId: c!.categoryId, modelNumber: r.model_number || null, availability,
        saleEnabled: bool(r.sale_enabled ?? ""), rentalEnabled: bool(r.rental_enabled ?? ""), maintenanceEnabled: bool(r.maintenance_enabled ?? ""),
        isCatalogueListed: bool(r.catalogue_listed ?? "true"),
      };
      const trs = (["nl", "en"] as const).filter((l) => r[`name_${l}`] && r[`slug_${l}`]).map((l) => ({ locale: l, name: r[`name_${l}`]!, slug: r[`slug_${l}`]!, shortDescription: r[`short_description_${l}`] || null }));
      ops.push(async () => {
        await prisma.$transaction(async (tx) => {
          const p = existing
            ? await tx.product.update({ where: { id: existing.id }, data: core })
            : await tx.product.create({ data: { ...core, sku: sku!, isActive: false } });
          for (const t of trs) {
            // Imports never change live content silently: texts of active products are left untouched.
            if (p.isActive && (await tx.productTranslation.findUnique({ where: { productId_locale: { productId: p.id, locale: t.locale } } }))) continue;
            await tx.productTranslation.upsert({
              where: { productId_locale: { productId: p.id, locale: t.locale } },
              create: { productId: p.id, locale: t.locale, name: t.name, slug: t.slug, shortDescription: t.shortDescription, seo: {} },
              update: { name: t.name, slug: t.slug, shortDescription: t.shortDescription },
            });
          }
        });
      });
    }
    const errors = plan.filter((p) => p.action === "error").length;
    if (!dryRun) {
      if (errors) throw badRequest(`Fix the ${errors} row(s) with errors before importing`, plan);
      for (const op of ops) await op();
      await audit(req, "product.import", "product", "*", { created: plan.filter((p) => p.action === "create").length, updated: plan.filter((p) => p.action === "update").length });
    }
    res.json({ dryRun, plan, summary: { create: plan.filter((p) => p.action === "create").length, update: plan.filter((p) => p.action === "update").length, errors } });
  }),
);

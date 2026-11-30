import { redirectOnSlugChange } from "../redirects/routes.js";
import { Router } from "express";
import { z } from "zod";
import { canTransition, transitionPermission, type PermissionKey } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { ah, AppError, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { assertCan, requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { enabledLocales } from "../languages/service.js";
import {
  AVAILABILITY, RELATION_TYPES, currentFile, isLive, mediaUrls, productCompleteness, productCoreInput, productPath,
  productTranslationInput, recomputeAvailability, translationData,
} from "./service.js";
import { csvToRows, rowsToCsv } from "./csv.js";

export const adminProductsRouter = Router();

const localeParam = async (v: unknown) => {
  if (typeof v !== "string" || !(await enabledLocales(true)).includes(v)) throw badRequest("Unknown language");
  return v;
};

const listQuery = pagination.extend({
  categoryId: z.uuid().optional(),
  manufacturerId: z.uuid().optional(),
  availability: z.enum(AVAILABILITY).optional(),
  status: z.enum(["DRAFT", "IN_REVIEW", "SCHEDULED", "PUBLISHED", "ARCHIVED"]).optional(),
  verification: z.enum(["pending", "verified"]).optional(),
  listing: z.enum(["catalogue", "service"]).optional(),
  deleted: z.enum(["1"]).optional(),
});

adminProductsRouter.get(
  "/",
  requirePermission("products.view"),
  ah(async (req, res) => {
    const f = parseQuery(listQuery, req);
    const where = {
      deletedAt: f.deleted ? { not: null } : null,
      ...(f.categoryId ? { categoryId: f.categoryId } : {}),
      ...(f.manufacturerId ? { manufacturerId: f.manufacturerId } : {}),
      ...(f.availability ? { availability: f.availability } : {}),
      ...(f.verification ? { needsVerification: f.verification === "pending" } : {}),
      ...(f.listing ? { isCatalogueListed: f.listing === "catalogue" } : {}),
      ...(f.status ? { translations: { some: { status: f.status } } } : {}),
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
    };
    const [total, rows, locales] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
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
            availabilityMode: p.availabilityMode,
            saleEnabled: p.saleEnabled,
            rentalEnabled: p.rentalEnabled,
            isFeatured: p.isFeatured,
            isCatalogueListed: p.isCatalogueListed,
            needsVerification: p.needsVerification,
            deletedAt: p.deletedAt,
            documents: p._count.documents,
            units: p._count.inventoryUnits,
            image: img ? mediaUrls(img, "nl").small : null,
            translations: Object.fromEntries(
              locales.map((l) => {
                const t = p.translations.find((x) => x.locale === l);
                return [l, t ? { name: t.name, status: t.status, completeness: productCompleteness(t, Boolean(img)).percent } : null];
              }),
            ),
          };
        }),
        total, f.page, f.pageSize,
      ),
      locales,
    });
  }),
);

adminProductsRouter.post(
  "/",
  requirePermission("products.create"),
  ah(async (req, res) => {
    const body = parseBody(z.object({ manufacturerId: z.uuid(), categoryId: z.uuid(), locale: z.string(), name: z.string().trim().min(1).max(160), slug: productTranslationInput.shape.slug }), req);
    await localeParam(body.locale);
    const p = await prisma.product.create({
      data: {
        manufacturerId: body.manufacturerId, categoryId: body.categoryId,
        translations: { create: { locale: body.locale, name: body.name, slug: body.slug, seo: {}, updatedBy: req.auth!.user.id } },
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
        p.translations.map((t) => [t.locale, { ...t, isLive: isLive(t), path: productPath(t.locale, t.slug), completeness: productCompleteness(t, hasImage) }]),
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
    await recomputeAvailability(id);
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
    const existing = await prisma.productTranslation.findUnique({ where: { productId_locale: { productId: id, locale } } });
    if (existing && isLive(existing)) assertCan(req, "products.publish");
    const clash = await prisma.productTranslation.findUnique({ where: { locale_slug: { locale, slug: body.slug } } });
    if (clash && clash.productId !== id) throw conflict(`The address ${productPath(locale, body.slug)} is already used by another product`);
    const data = { ...translationData(body), updatedBy: req.auth!.user.id };
    const t = await prisma.productTranslation.upsert({
      where: { productId_locale: { productId: id, locale } },
      create: { ...data, productId: id, locale },
      update: data,
    });
    await redirectOnSlugChange(existing ? productPath(locale, existing.slug) : null, productPath(locale, t.slug), Boolean(existing && isLive(existing)));
    await audit(req, existing ? "product_translation.update" : "product_translation.create", "product_translation", t.id, { locale, name: body.name, slug: body.slug });
    res.json({ ok: true });
  }),
);

adminProductsRouter.post(
  "/:id/translations/:locale/transition",
  requirePermission("products.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locale = await localeParam(req.params.locale);
    const { to, publishAt } = parseBody(z.object({ to: z.enum(["DRAFT", "IN_REVIEW", "SCHEDULED", "PUBLISHED", "ARCHIVED"]), publishAt: z.iso.datetime().optional() }), req);
    const t = await prisma.productTranslation.findUnique({ where: { productId_locale: { productId: id, locale } }, include: { product: true } });
    if (!t) throw notFound("Language version");
    if (!canTransition("publication", t.status, to)) throw conflict(`A ${t.status} product cannot move to ${to}`);
    assertCan(req, `products.${transitionPermission("publication", to)}` as PermissionKey);
    if (to === "PUBLISHED" || to === "SCHEDULED") {
      if (t.product.needsVerification) throw new AppError(409, "VERIFICATION_REQUIRED", "A Product Manager must verify this product's data against manufacturer documentation before it can be published");
      if (!t.shortDescription) throw badRequest("Add a short description before publishing");
      if (to === "SCHEDULED" && (!publishAt || new Date(publishAt) <= new Date())) throw badRequest("Choose a publication date in the future");
    }
    await prisma.productTranslation.update({
      where: { id: t.id },
      data: { status: to, publishAt: to === "SCHEDULED" ? new Date(publishAt!) : to === "PUBLISHED" ? new Date() : t.publishAt },
    });
    await audit(req, "product_translation.transition", "product_translation", t.id, { locale, from: t.status, to });
    res.json({ ok: true });
  }),
);

adminProductsRouter.post(
  "/:id/verify",
  requirePermission("products.approve"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { verified } = parseBody(z.object({ verified: z.boolean() }), req);
    await prisma.product.update({ where: { id }, data: { needsVerification: !verified } });
    // Un-verifying takes the product offline everywhere.
    if (!verified) await prisma.productTranslation.updateMany({ where: { productId: id, status: { in: ["PUBLISHED", "SCHEDULED"] } }, data: { status: "DRAFT" } });
    await audit(req, verified ? "product.verify" : "product.unverify", "product", id);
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

/** Specifications: values are shown publicly only when verified against a source document (spec §8.4). */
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
          sourceDocId: z.uuid().nullable().default(null),
          verified: z.boolean(),
        })).max(80),
      }),
      req,
    );
    const attrs = new Map((await prisma.productAttribute.findMany()).map((a) => [a.id, a]));
    const now = new Date();
    const rows = specs.map((s) => {
      const a = attrs.get(s.attributeId);
      if (!a) throw badRequest("Unknown specification");
      if (s.verified && !s.sourceDocId) throw badRequest(`"${(a.labels as Record<string, string>).en ?? a.key}": choose the manufacturer document it was verified against`);
      const base = { productId: id, attributeId: a.id, sourceDocId: s.sourceDocId, verifiedBy: s.verified ? req.auth!.user.id : null, verifiedAt: s.verified ? now : null };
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
    await audit(req, "product.specs", "product", id, { count: rows.length, verified: rows.filter((r) => r.verifiedAt).length });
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

adminProductsRouter.post(
  "/:id/duplicate",
  requirePermission("products.create"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const p = await prisma.product.findUnique({ where: { id }, include: { translations: true, images: true, documents: true, attributes: true } });
    if (!p) throw notFound("Product");
    const suffix = `-copy-${Date.now().toString(36)}`;
    const copy = await prisma.product.create({
      data: {
        manufacturerId: p.manufacturerId, categoryId: p.categoryId, modelNumber: p.modelNumber, sku: null, udiDi: null,
        availability: p.availability, availabilityMode: "MANUAL", isCatalogueListed: p.isCatalogueListed,
        saleEnabled: p.saleEnabled, rentalEnabled: p.rentalEnabled, maintenanceEnabled: p.maintenanceEnabled,
        isFeatured: false, needsVerification: true, sortOrder: p.sortOrder + 1,
        translations: {
          create: p.translations.map((t) => ({
            locale: t.locale, name: `${t.name} (copy)`, slug: `${t.slug}${suffix}`, shortDescription: t.shortDescription, fullDescription: t.fullDescription,
            keyFeatures: t.keyFeatures ?? [], intendedUse: t.intendedUse, safetyInfo: t.safetyInfo, warrantyInfo: t.warrantyInfo, seo: t.seo ?? {}, status: "DRAFT",
          })),
        },
        images: { create: p.images.map(({ mediaId, isPrimary, sortOrder }) => ({ mediaId, isPrimary, sortOrder })) },
        documents: { create: p.documents.map(({ documentId, sortOrder }) => ({ documentId, sortOrder })) },
        // Specification values are copied unverified: they must be checked for the new model.
        attributes: { create: p.attributes.map(({ attributeId, valueNumber, valueText, valueBool }) => ({ attributeId, valueNumber, valueText, valueBool })) },
      },
    });
    await audit(req, "product.duplicate", "product", copy.id, { from: id });
    res.status(201).json({ id: copy.id });
  }),
);

adminProductsRouter.delete(
  "/:id",
  requirePermission("products.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const units = await prisma.inventoryUnit.count({ where: { productId: id, condition: { not: "RETIRED" } } });
    if (units) throw conflict(`${units} physical unit(s) still belong to this product. Retire or move them first.`);
    await prisma.product.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(req, "product.delete", "product", id);
    res.status(204).end();
  }),
);

adminProductsRouter.post(
  "/:id/restore",
  requirePermission("products.restore"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    await prisma.product.update({ where: { id }, data: { deletedAt: null } });
    await prisma.productTranslation.updateMany({ where: { productId: id }, data: { status: "DRAFT" } });
    await audit(req, "product.restore", "product", id);
    res.json({ ok: true });
  }),
);

/** Bulk actions (spec §8.5). Each item is checked like its single-item endpoint. */
adminProductsRouter.post(
  "/bulk",
  requirePermission("products.edit"),
  ah(async (req, res) => {
    const body = parseBody(
      z.discriminatedUnion("action", [
        z.object({ action: z.literal("availability"), ids: z.array(z.uuid()).min(1).max(200), value: z.enum(AVAILABILITY) }),
        z.object({ action: z.literal("featured"), ids: z.array(z.uuid()).min(1).max(200), value: z.boolean() }),
        z.object({ action: z.literal("verify"), ids: z.array(z.uuid()).min(1).max(200) }),
        z.object({ action: z.literal("publish"), ids: z.array(z.uuid()).min(1).max(200), locale: z.string() }),
        z.object({ action: z.literal("unpublish"), ids: z.array(z.uuid()).min(1).max(200), locale: z.string() }),
      ]),
      req,
    );
    const results: { id: string; ok: boolean; error?: string }[] = [];
    if (body.action === "availability" || body.action === "featured") {
      assertCan(req, "products.manage");
      const data = body.action === "availability" ? { availability: body.value } : { isFeatured: body.value };
      const r = await prisma.product.updateMany({ where: { id: { in: body.ids }, ...(body.action === "availability" ? { availabilityMode: "MANUAL" as const } : {}) }, data });
      await audit(req, `product.bulk_${body.action}`, "product", body.ids.join(","), { value: body.value, updated: r.count });
      res.json({ updated: r.count, skipped: body.ids.length - r.count });
      return;
    }
    if (body.action === "verify") {
      assertCan(req, "products.approve");
      const r = await prisma.product.updateMany({ where: { id: { in: body.ids } }, data: { needsVerification: false } });
      await audit(req, "product.bulk_verify", "product", body.ids.join(","), { updated: r.count });
      res.json({ updated: r.count, skipped: 0 });
      return;
    }
    const locale = await localeParam(body.locale);
    assertCan(req, "products.publish");
    for (const id of body.ids) {
      const t = await prisma.productTranslation.findUnique({ where: { productId_locale: { productId: id, locale } }, include: { product: true } });
      const to = body.action === "publish" ? "PUBLISHED" : "DRAFT";
      if (!t) results.push({ id, ok: false, error: "No translation in this language" });
      else if (t.status === to) results.push({ id, ok: true });
      else if (!canTransition("publication", t.status, to)) results.push({ id, ok: false, error: `Cannot move ${t.status} to ${to}` });
      else if (to === "PUBLISHED" && t.product.needsVerification) results.push({ id, ok: false, error: "Not verified" });
      else if (to === "PUBLISHED" && !t.shortDescription) results.push({ id, ok: false, error: "Missing short description" });
      else {
        await prisma.productTranslation.update({ where: { id: t.id }, data: { status: to, publishAt: to === "PUBLISHED" ? new Date() : t.publishAt } });
        results.push({ id, ok: true });
      }
    }
    await audit(req, `product.bulk_${body.action}`, "product", body.ids.join(","), { locale, results });
    res.json({ updated: results.filter((r) => r.ok).length, skipped: results.filter((r) => !r.ok).length, results });
  }),
);

// ───── CSV export / import (spec §8.5) ─────

const CSV_COLUMNS = [
  "sku", "manufacturer", "category_slug_nl", "model_number", "availability", "sale_enabled", "rental_enabled",
  "maintenance_enabled", "catalogue_listed", "name_nl", "slug_nl", "short_description_nl", "name_en", "slug_en", "short_description_en",
] as const;

adminProductsRouter.get(
  "/export/csv",
  requirePermission("products.export"),
  ah(async (req, res) => {
    const products = await prisma.product.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
      include: { manufacturer: true, category: { include: { translations: true } }, translations: true },
    });
    const rows = products.map((p) => {
      const nl = p.translations.find((t) => t.locale === "nl");
      const en = p.translations.find((t) => t.locale === "en");
      return {
        sku: p.sku ?? "", manufacturer: p.manufacturer.name, category_slug_nl: p.category.translations.find((t) => t.locale === "nl")?.slug ?? "",
        model_number: p.modelNumber ?? "", availability: p.availability, sale_enabled: String(p.saleEnabled), rental_enabled: String(p.rentalEnabled),
        maintenance_enabled: String(p.maintenanceEnabled), catalogue_listed: String(p.isCatalogueListed),
        name_nl: nl?.name ?? "", slug_nl: nl?.slug ?? "", short_description_nl: nl?.shortDescription ?? "",
        name_en: en?.name ?? "", slug_en: en?.slug ?? "", short_description_en: en?.shortDescription ?? "",
      };
    });
    await audit(req, "product.export", "product", "*", { count: rows.length });
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="fermeditech-products-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send("﻿" + rowsToCsv([...CSV_COLUMNS], rows));
  }),
);

/**
 * Import: rows are matched on SKU (required). Existing products are updated, new ones created as
 * DRAFT + needs verification. `dryRun: true` returns the planned changes without writing anything.
 */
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
            : await tx.product.create({ data: { ...core, sku: sku!, needsVerification: true } });
          for (const t of trs) {
            const cur = await tx.productTranslation.findUnique({ where: { productId_locale: { productId: p.id, locale: t.locale } } });
            // Imports never change live content silently: live translations are left untouched.
            if (cur && isLive(cur)) continue;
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

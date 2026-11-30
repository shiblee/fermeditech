// Anonymous catalogue endpoints for the server-rendered website.
// Only verified, published, catalogue-listed products are ever returned (D6).
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { ah, badRequest } from "../../core/errors.js";
import { enabledLocales } from "../languages/service.js";
import { AVAILABILITY, categoryPath, currentFile, isLive, liveProductWhere, mediaUrls, productPath } from "./service.js";

export const publicCatalogueRouter = Router();

async function localeOf(v: unknown) {
  const l = z.string().max(10).parse(v ?? "");
  if (!(await enabledLocales()).includes(l)) throw badRequest("Unknown language");
  return l;
}

const cache = (res: { set: (k: string, v: string) => void }) => res.set("Cache-Control", "public, max-age=30, stale-while-revalidate=120");

publicCatalogueRouter.get(
  "/categories",
  ah(async (req, res) => {
    const locale = await localeOf(req.query.locale);
    const live = liveProductWhere(locale);
    const rows = await prisma.category.findMany({
      where: { isVisible: true },
      orderBy: { sortOrder: "asc" },
      include: { translations: true, _count: { select: { products: { where: live } } } },
    });
    cache(res);
    res.json({
      items: rows.flatMap((c) => {
        const t = c.translations.find((x) => x.locale === locale);
        if (!t) return [];
        return [{
          id: c.id, parentId: c.parentId, name: t.name, slug: t.slug, description: t.description, seo: t.seo, productCount: c._count.products,
          path: categoryPath(locale, t.slug),
          alternates: c.translations.map((o) => ({ locale: o.locale, path: categoryPath(o.locale, o.slug) })),
        }];
      }),
    });
  }),
);

const listQuery = z.object({
  locale: z.string(),
  category: z.string().max(120).optional(),
  manufacturer: z.string().max(120).optional(),
  availability: z.string().max(200).optional(), // comma-separated
  available: z.enum(["purchase", "rental", "koop", "huur"]).optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(["featured", "name", "manufacturer"]).default("featured"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(12),
});

type ProductRow = Awaited<ReturnType<typeof loadProducts>>[number];
const loadProducts = (where: object, take?: number, skip?: number) =>
  prisma.product.findMany({
    where,
    take,
    skip,
    include: {
      manufacturer: true,
      category: { include: { translations: true } },
      translations: true,
      images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
    },
  });

async function cards(rows: ProductRow[], locale: string) {
  const media = new Map((await prisma.media.findMany({ where: { id: { in: rows.flatMap((r) => r.images.map((i) => i.mediaId)) } } })).map((m) => [m.id, m]));
  return rows.map((p) => {
    const t = p.translations.find((x) => x.locale === locale)!;
    const img = p.images[0] ? media.get(p.images[0].mediaId) : undefined;
    const cat = p.category.translations.find((x) => x.locale === locale);
    return {
      id: p.id, name: t.name, slug: t.slug, path: productPath(locale, t.slug), shortDescription: t.shortDescription,
      manufacturer: p.manufacturer.name, modelNumber: p.modelNumber, availability: p.availability,
      saleEnabled: p.saleEnabled, rentalEnabled: p.rentalEnabled, isFeatured: p.isFeatured,
      category: cat ? { name: cat.name, slug: cat.slug } : null,
      image: img ? mediaUrls(img, locale) : null,
    };
  });
}

publicCatalogueRouter.get(
  "/products",
  ah(async (req, res) => {
    const f = listQuery.parse(req.query);
    const locale = await localeOf(f.locale);
    const base = liveProductWhere(locale);
    const category = f.category ? await prisma.categoryTranslation.findUnique({ where: { locale_slug: { locale, slug: f.category } } }) : null;
    if (f.category && !category) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Category not found" } });
      return;
    }
    const availability = (f.availability ?? "").split(",").filter((a): a is (typeof AVAILABILITY)[number] => (AVAILABILITY as readonly string[]).includes(a));
    const manufacturers = (f.manufacturer ?? "").split(",").filter(Boolean);
    const purpose = f.available === "purchase" || f.available === "koop" ? { saleEnabled: true } : f.available === "rental" || f.available === "huur" ? { rentalEnabled: true } : {};
    const search = f.q
      ? {
          OR: [
            { modelNumber: { contains: f.q, mode: "insensitive" as const } },
            { manufacturer: { name: { contains: f.q, mode: "insensitive" as const } } },
            { translations: { some: { locale, OR: [{ name: { contains: f.q, mode: "insensitive" as const } }, { shortDescription: { contains: f.q, mode: "insensitive" as const } }] } } },
          ],
        }
      : {};
    // Facets are computed with every filter except their own (standard faceted search).
    const scope = { ...base, ...search, ...(category ? { categoryId: category.categoryId } : {}) };
    // Specification filters (verified values only): spec_<key>=true for yes/no, spec_<key>_max=<n> for numbers.
    const filterable = await prisma.productAttribute.findMany({ where: { isFilterable: true }, orderBy: { sortOrder: "asc" } });
    const specConditions: Prisma.ProductWhereInput[] = filterable.flatMap((a): Prisma.ProductWhereInput[] => {
      if (a.dataType === "BOOLEAN" && req.query[`spec_${a.key}`] === "true") {
        return [{ attributes: { some: { attributeId: a.id, valueBool: true, verifiedAt: { not: null } } } }];
      }
      const max = Number(req.query[`spec_${a.key}_max`]);
      if (a.dataType === "NUMBER" && req.query[`spec_${a.key}_max`] && Number.isFinite(max)) {
        return [{ attributes: { some: { attributeId: a.id, valueNumber: { lte: max }, verifiedAt: { not: null } } } }];
      }
      return [];
    });
    const where = {
      ...scope,
      ...purpose,
      ...(availability.length ? { availability: { in: availability } } : {}),
      ...(manufacturers.length ? { manufacturer: { slug: { in: manufacturers } } } : {}),
      ...(specConditions.length ? { AND: specConditions } : {}),
    };
    const [total, all, manuFacet, availFacet] = await Promise.all([
      prisma.product.count({ where }),
      loadProducts(where),
      prisma.product.findMany({ where: { ...scope, ...purpose, ...(availability.length ? { availability: { in: availability } } : {}) }, select: { manufacturer: { select: { name: true, slug: true } } } }),
      prisma.product.groupBy({ by: ["availability"], _count: true, where: { ...scope, ...purpose, ...(manufacturers.length ? { manufacturer: { slug: { in: manufacturers } } } : {}) } }),
    ]);
    const specValues = filterable.length
      ? await prisma.productAttributeValue.findMany({ where: { attributeId: { in: filterable.map((a) => a.id) }, verifiedAt: { not: null }, product: scope } })
      : [];
    const specFacets = filterable.flatMap((a) => {
      const vals = specValues.filter((v) => v.attributeId === a.id);
      if (!vals.length) return [];
      const nums = vals.map((v) => Number(v.valueNumber)).filter(Number.isFinite);
      return [{
        key: a.key, dataType: a.dataType, unit: a.unit, label: (a.labels as Record<string, string>)[locale] ?? a.key,
        ...(a.dataType === "NUMBER" ? { min: Math.min(...nums), max: Math.max(...nums) } : { count: vals.filter((v) => v.valueBool).length }),
      }];
    });
    const name = (p: ProductRow) => p.translations.find((t) => t.locale === locale)?.name ?? "";
    const sorted = all.sort((a, b) =>
      f.sort === "name" ? name(a).localeCompare(name(b), locale)
        : f.sort === "manufacturer" ? a.manufacturer.name.localeCompare(b.manufacturer.name) || name(a).localeCompare(name(b), locale)
          : Number(b.isFeatured) - Number(a.isFeatured) || a.sortOrder - b.sortOrder,
    );
    const pageRows = sorted.slice((f.page - 1) * f.pageSize, f.page * f.pageSize);
    const manuCounts = new Map<string, { name: string; slug: string; count: number }>();
    for (const m of manuFacet) {
      const e = manuCounts.get(m.manufacturer.slug) ?? { ...m.manufacturer, count: 0 };
      e.count++;
      manuCounts.set(m.manufacturer.slug, e);
    }
    cache(res);
    res.json({
      items: await cards(pageRows, locale),
      total,
      page: f.page,
      pageSize: f.pageSize,
      pageCount: Math.max(1, Math.ceil(total / f.pageSize)),
      facets: {
        manufacturers: [...manuCounts.values()].sort((a, b) => a.name.localeCompare(b.name)),
        availability: availFacet.map((a) => ({ value: a.availability, count: a._count })),
        specs: specFacets,
      },
      category: category ? { id: category.categoryId, name: category.name, slug: category.slug, description: category.description, seo: category.seo } : null,
    });
  }),
);

publicCatalogueRouter.get(
  "/products/:slug",
  ah(async (req, res) => {
    const locale = await localeOf(req.query.locale);
    const slug = z.string().max(200).parse(req.params.slug);
    const now = new Date();
    const t = await prisma.productTranslation.findUnique({
      where: { locale_slug: { locale, slug } },
      include: {
        product: {
          include: {
            manufacturer: true,
            category: { include: { translations: true } },
            translations: true,
            images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
            documents: { orderBy: { sortOrder: "asc" }, include: { document: { include: { versions: { include: { media: true } } } } } },
            attributes: { where: { verifiedAt: { not: null } }, include: { attribute: true } },
            relatedFrom: { include: { to: { include: { manufacturer: true, category: { include: { translations: true } }, translations: true, images: { orderBy: [{ isPrimary: "desc" }], take: 1 } } } } },
          },
        },
      },
    });
    const p = t?.product;
    if (!t || !p || p.deletedAt || p.needsVerification || !p.isCatalogueListed || !isLive(t, now)) {
      const other = await prisma.productTranslation.findMany({ where: { slug }, include: { product: { include: { translations: true } } } });
      const availableIn = other.flatMap((o) => o.product.translations.filter((x) => x.locale !== locale && isLive(x, now) && !o.product.needsVerification && !o.product.deletedAt)
        .map((x) => ({ locale: x.locale, path: productPath(x.locale, x.slug), title: x.name })));
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Product not found" }, availableIn });
      return;
    }
    const media = new Map((await prisma.media.findMany({ where: { id: { in: p.images.map((i) => i.mediaId) } } })).map((m) => [m.id, m]));
    const relatedLive = p.relatedFrom.filter((r) => !r.to.deletedAt && !r.to.needsVerification && r.to.isCatalogueListed && r.to.translations.some((x) => x.locale === locale && isLive(x, now)));
    const cat = p.category.translations.find((x) => x.locale === locale);
    cache(res);
    res.json({
      product: {
        id: p.id, name: t.name, slug: t.slug, shortDescription: t.shortDescription, fullDescription: t.fullDescription,
        keyFeatures: (t.keyFeatures as string[] | null) ?? [], intendedUse: t.intendedUse, safetyInfo: t.safetyInfo, warrantyInfo: t.warrantyInfo,
        seo: t.seo, updatedAt: t.updatedAt,
        manufacturer: { name: p.manufacturer.name, website: p.manufacturer.website },
        modelNumber: p.modelNumber, sku: p.sku, availability: p.availability,
        saleEnabled: p.saleEnabled, rentalEnabled: p.rentalEnabled, maintenanceEnabled: p.maintenanceEnabled,
        category: cat ? { name: cat.name, slug: cat.slug, path: categoryPath(locale, cat.slug) } : null,
        images: p.images.flatMap((i) => (media.get(i.mediaId) ? [mediaUrls(media.get(i.mediaId)!, locale)] : [])),
        documents: p.documents
          .filter((d) => d.document.status === "PUBLISHED" && d.document.visibility === "PUBLIC")
          .map((d) => ({ id: d.document.id, type: d.document.type, title: (d.document.title as Record<string, string>)[locale] || Object.values(d.document.title as Record<string, string>)[0], language: d.document.locale, file: currentFile(d.document) })),
        specs: p.attributes
          .sort((a, b) => a.attribute.group.localeCompare(b.attribute.group) || a.attribute.sortOrder - b.attribute.sortOrder)
          .map((a) => ({
            group: a.attribute.group, label: (a.attribute.labels as Record<string, string>)[locale] ?? a.attribute.key, unit: a.attribute.unit,
            value: a.valueNumber !== null ? Number(a.valueNumber) : a.valueBool !== null ? a.valueBool : a.valueText,
          })),
        related: await cards(relatedLive.map((r) => r.to), locale),
        alternates: p.translations.filter((x) => isLive(x, now)).map((x) => ({ locale: x.locale, path: productPath(x.locale, x.slug) })),
      },
    });
  }),
);

publicCatalogueRouter.get(
  "/compare",
  ah(async (req, res) => {
    const locale = await localeOf(req.query.locale);
    const ids = z.array(z.uuid()).max(4).parse(String(req.query.ids ?? "").split(",").filter(Boolean));
    const rows = await prisma.product.findMany({
      where: { id: { in: ids }, ...liveProductWhere(locale) },
      include: {
        manufacturer: true, category: { include: { translations: true } }, translations: true,
        images: { orderBy: [{ isPrimary: "desc" }], take: 1 },
        attributes: { where: { verifiedAt: { not: null } }, include: { attribute: true } },
      },
    });
    const base = await cards(rows, locale);
    const attrs = new Map<string, { key: string; label: string; unit: string | null; group: string; sort: number }>();
    for (const r of rows) for (const a of r.attributes) attrs.set(a.attribute.key, { key: a.attribute.key, label: (a.attribute.labels as Record<string, string>)[locale] ?? a.attribute.key, unit: a.attribute.unit, group: a.attribute.group, sort: a.attribute.sortOrder });
    res.json({
      items: ids.flatMap((id) => {
        const c = base.find((b) => b.id === id);
        const r = rows.find((x) => x.id === id);
        if (!c || !r) return [];
        return [{ ...c, specs: Object.fromEntries(r.attributes.map((a) => [a.attribute.key, a.valueNumber !== null ? Number(a.valueNumber) : a.valueBool ?? a.valueText])) }];
      }),
      attributes: [...attrs.values()].sort((a, b) => a.group.localeCompare(b.group) || a.sort - b.sort),
    });
  }),
);

publicCatalogueRouter.get(
  "/featured",
  ah(async (req, res) => {
    const locale = await localeOf(req.query.locale);
    const ids = String(req.query.ids ?? "").split(",").filter((x) => z.uuid().safeParse(x).success).slice(0, 12);
    const limit = z.coerce.number().int().min(1).max(12).default(6).parse(req.query.limit ?? 6);
    let rows = await loadProducts({ ...liveProductWhere(locale), ...(ids.length ? { id: { in: ids } } : { isFeatured: true }) }, ids.length ? undefined : limit);
    // No products chosen and none marked "featured": show the first live catalogue products instead.
    if (!ids.length && rows.length === 0) rows = await loadProducts(liveProductWhere(locale), limit);
    const ordered = ids.length ? ids.flatMap((id) => rows.filter((r) => r.id === id)) : rows.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || a.sortOrder - b.sortOrder);
    cache(res);
    res.json({ items: await cards(ordered, locale) });
  }),
);

/** Product manuals of live products (Resources → Product manuals). */
publicCatalogueRouter.get(
  "/manuals",
  ah(async (req, res) => {
    const locale = await localeOf(req.query.locale);
    const rows = await prisma.productDocument.findMany({
      where: { document: { type: "MANUAL", status: "PUBLISHED", visibility: "PUBLIC" }, product: liveProductWhere(locale) },
      include: { document: { include: { versions: { include: { media: true } } } }, product: { include: { manufacturer: true, translations: true } } },
    });
    cache(res);
    res.json({
      items: rows.map((r) => {
        const t = r.product.translations.find((x) => x.locale === locale)!;
        return {
          id: r.document.id, product: t.name, productPath: productPath(locale, t.slug), manufacturer: r.product.manufacturer.name,
          title: (r.document.title as Record<string, string>)[locale] || Object.values(r.document.title as Record<string, string>)[0],
          language: r.document.locale, file: currentFile(r.document),
        };
      }).sort((a, b) => a.manufacturer.localeCompare(b.manufacturer) || a.product.localeCompare(b.product)),
    });
  }),
);

/** Equipment we maintain/repair, independent of what is for sale (spec §7.6). Names only; verified records. */
publicCatalogueRouter.get(
  "/supported",
  ah(async (req, res) => {
    const locale = await localeOf(req.query.locale);
    const rows = await prisma.product.findMany({
      where: { deletedAt: null, needsVerification: false, maintenanceEnabled: true, translations: { some: { locale } } },
      include: { manufacturer: true, category: { include: { translations: { where: { locale } } } }, translations: true },
      orderBy: { sortOrder: "asc" },
    });
    const now = new Date();
    cache(res);
    res.json({
      items: rows.map((p) => {
        const t = p.translations.find((x) => x.locale === locale)!;
        const live = p.isCatalogueListed && isLive(t, now);
        return { id: p.id, name: t.name, manufacturer: p.manufacturer.name, category: p.category.translations[0]?.name ?? "", path: live ? productPath(locale, t.slug) : null };
      }),
    });
  }),
);

/** All live product URLs for the sitemap. */
export async function productSitemapEntries() {
  const locales = await enabledLocales();
  const rows = await prisma.product.findMany({ where: { deletedAt: null, needsVerification: false, isCatalogueListed: true }, include: { translations: true } });
  const now = new Date();
  return rows.flatMap((p) => {
    const live = p.translations.filter((t) => locales.includes(t.locale) && isLive(t, now) && !String((t.seo as { robots?: string } | null)?.robots ?? "").startsWith("noindex"));
    return live.map((t) => ({ path: productPath(t.locale, t.slug), lastModified: t.updatedAt, alternates: live.map((o) => ({ locale: o.locale, path: productPath(o.locale, o.slug) })) }));
  });
}

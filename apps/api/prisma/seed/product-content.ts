// Applies prisma/content/products.ts: manufacturer, model number, SKU, Dutch and English texts, specifications,
// manufacturer photos and documents, and related products (docs/18-product-content.md).
// Downloads are untrusted: every file goes through storeFile() (content sniffing, malware scan, images re-encoded)
// and keeps its address in media.source_url. Safe to run repeatedly: files are reused by source address, and
// texts, specifications and core fields are only filled where they are empty, unless --overwrite is given.
import { slugify } from "@fermeditech/shared";
import { prisma } from "../../src/core/db.js";
import { sanitizeRichText } from "../../src/core/sanitize.js";
import { storeFile } from "../../src/modules/media/routes.js";
import { NEW_MANUFACTURERS, PRODUCT_CONTENT, RETIRED_MANUFACTURERS, type ProductContent, type RelType } from "../content/products.js";

const OVERWRITE = process.argv.includes("--overwrite");
const MAX_BYTES = 50 * 1024 * 1024;
/** Products that were seeded under another manufacturer before the content was checked. */
const LEGACY_MANUFACTURER: Record<string, string> = { "Nidek Nuvo Lite": "GCE Healthcare", "Drive DeVilbiss iGo2": "Drive DeVilbiss" };
const report = { products: 0, texts: 0, specs: 0, images: 0, documents: 0, reused: 0, related: 0, failed: [] as string[] };

async function download(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(180_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; FermeditechContentImport/1.0)", Accept: "*/*" }, redirect: "follow" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("larger than 50 MB");
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error("larger than 50 MB");
    return buf;
  } catch (e) {
    report.failed.push(`${url}: ${(e as Error).message}`);
    return null;
  }
}

const fileName = (url: string) => decodeURIComponent(new URL(url).pathname.split("/").pop() || "file").replace(/@2x/, "");

/** The media row for a source address: reused when it was imported before, otherwise downloaded and stored. */
async function mediaFor(url: string, alt?: Record<string, string>) {
  const existing = await prisma.media.findFirst({ where: { sourceUrl: url, deletedAt: null } });
  if (existing) {
    report.reused++;
    return existing;
  }
  const buf = await download(url);
  if (!buf) return null;
  try {
    return await storeFile(buf, fileName(url), "PUBLIC", null, { sourceUrl: url, ...(alt ? { altText: alt } : {}) });
  } catch (e) {
    report.failed.push(`${url}: ${(e as Error).message}`);
    return null;
  }
}

const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

async function findProduct(key: string) {
  const t = await prisma.productTranslation.findUnique({ where: { locale_slug: { locale: "nl", slug: slugify(key) } } });
  return t ? prisma.product.findUnique({ where: { id: t.productId }, include: { manufacturer: true, translations: true, images: true, documents: true, attributes: true } }) : null;
}

async function applyProduct(c: ProductContent, manufacturerIds: Map<string, string>, attributeIds: Map<string, string>) {
  const product = await findProduct(c.key);
  if (!product) {
    report.failed.push(`${c.key}: product not found`);
    return null;
  }
  report.products++;

  // Core fields
  const target = manufacturerIds.get(c.manufacturer);
  if (!target) throw new Error(`Manufacturer ${c.manufacturer} is missing`);
  const moveManufacturer = product.manufacturerId !== target && (OVERWRITE || LEGACY_MANUFACTURER[c.key] === product.manufacturer.name);
  const skuTaken = c.sku && (await prisma.product.findFirst({ where: { sku: c.sku, id: { not: product.id } } }));
  if (skuTaken) report.failed.push(`${c.key}: SKU ${c.sku} is already used by another product`);
  await prisma.product.update({
    where: { id: product.id },
    data: {
      ...(moveManufacturer ? { manufacturerId: target } : {}),
      ...((OVERWRITE || isEmpty(product.modelNumber)) && c.modelNumber ? { modelNumber: c.modelNumber } : {}),
      ...((OVERWRITE || isEmpty(product.sku)) && !skuTaken ? { sku: c.sku } : {}),
    },
  });

  // Texts (the address/slug is kept: the server manages it)
  for (const locale of ["nl", "en"] as const) {
    const t = c[locale];
    const current = product.translations.find((x) => x.locale === locale);
    if (current && !OVERWRITE && !isEmpty(current.fullDescription)) continue;
    const data = {
      name: t.name, shortDescription: t.shortDescription, fullDescription: sanitizeRichText(t.fullDescription),
      keyFeatures: t.keyFeatures, intendedUse: t.intendedUse, safetyInfo: t.safetyInfo, warrantyInfo: t.warrantyInfo,
    };
    if (current) await prisma.productTranslation.update({ where: { id: current.id }, data });
    else await prisma.productTranslation.create({ data: { ...data, productId: product.id, locale, slug: slugify(t.name), seo: {} } });
    report.texts++;
  }

  // Specifications
  if (OVERWRITE || product.attributes.length === 0) {
    const rows = Object.entries(c.specs).map(([key, value]) => {
      const attributeId = attributeIds.get(key);
      if (!attributeId) throw new Error(`Specification type ${key} is missing`);
      return typeof value === "number" ? { productId: product.id, attributeId, valueNumber: value }
        : typeof value === "boolean" ? { productId: product.id, attributeId, valueBool: value }
          : { productId: product.id, attributeId, valueText: value };
    });
    await prisma.$transaction([
      prisma.productAttributeValue.deleteMany({ where: { productId: product.id } }),
      prisma.productAttributeValue.createMany({ data: rows }),
    ]);
    if (rows.length) report.specs++;
  }

  // Images: manufacturer photos first (the first is the main image), then the images already there.
  let added = 0;
  const official: string[] = [];
  for (const url of c.images) {
    const media = await mediaFor(url, { nl: c.nl.name, en: c.en.name });
    if (!media) continue;
    official.push(media.id);
    if (!product.images.some((i) => i.mediaId === media.id)) {
      await prisma.productImage.create({ data: { productId: product.id, mediaId: media.id } });
      added++;
      report.images++;
    }
  }
  if (added || OVERWRITE) {
    const order = [...official, ...product.images.map((i) => i.mediaId).filter((id) => !official.includes(id))];
    for (const [i, mediaId] of order.entries()) {
      await prisma.productImage.update({ where: { productId_mediaId: { productId: product.id, mediaId } }, data: { sortOrder: i, isPrimary: i === 0 } });
    }
  }

  // Documents: reused by file source; new ones are published and listed after the existing ones.
  let sort = product.documents.length;
  for (const d of c.documents) {
    const media = await mediaFor(d.url);
    if (!media) continue;
    let doc = (await prisma.documentVersion.findFirst({ where: { mediaId: media.id }, include: { document: true } }))?.document;
    if (!doc) {
      doc = await prisma.document.create({
        data: {
          type: d.type, visibility: "PUBLIC", locale: d.locale, status: "PUBLISHED", title: d.title,
          versions: { create: { version: 1, mediaId: media.id, isCurrent: true, notes: `Downloaded from ${d.url}` } },
        },
      });
      report.documents++;
    }
    if (!product.documents.some((x) => x.documentId === doc!.id)) {
      await prisma.productDocument.create({ data: { productId: product.id, documentId: doc.id, sortOrder: sort++ } });
    }
  }
  if (c.existingManualLocale !== undefined) {
    // The manual imported from the old website had no recorded language.
    await prisma.document.updateMany({
      where: { locale: null, type: "MANUAL", products: { some: { productId: product.id } }, versions: { some: { media: { sourceUrl: { contains: "fermeditech.nl" } } } } },
      data: { locale: c.existingManualLocale },
    });
  }
  return product.id;
}

const REVERSE: Record<RelType, RelType> = { RELATED: "RELATED", COMPATIBLE: "COMPATIBLE", VARIANT: "VARIANT", ACCESSORY: "COMPATIBLE", SPARE_PART: "COMPATIBLE" };

// ------------------------------------------------------------------ run

for (const name of NEW_MANUFACTURERS) {
  await prisma.manufacturer.upsert({ where: { name }, create: { name, slug: slugify(name), isActive: true }, update: {} });
}
const manufacturerIds = new Map((await prisma.manufacturer.findMany()).map((m) => [m.name, m.id]));
const attributeIds = new Map((await prisma.productAttribute.findMany()).map((a) => [a.key, a.id]));

const ids = new Map<string, string>();
for (const c of PRODUCT_CONTENT) {
  const id = await applyProduct(c, manufacturerIds, attributeIds);
  if (id) ids.set(c.key, id);
  console.log(`${id ? "✓" : "✗"} ${c.key}`);
}

const pairs = new Map<string, { fromId: string; toId: string; type: string }>();
for (const c of PRODUCT_CONTENT) {
  const from = ids.get(c.key);
  for (const r of c.related) {
    const to = ids.get(r.key);
    if (!from || !to) {
      report.failed.push(`related ${c.key} → ${r.key}: product not found`);
      continue;
    }
    pairs.set(`${from}|${to}|${r.type}`, { fromId: from, toId: to, type: r.type });
    pairs.set(`${to}|${from}|${REVERSE[r.type]}`, { fromId: to, toId: from, type: REVERSE[r.type] });
  }
}
report.related = (await prisma.productRelationship.createMany({ data: [...pairs.values()], skipDuplicates: true })).count;

for (const name of RETIRED_MANUFACTURERS) {
  const m = await prisma.manufacturer.findUnique({ where: { name }, include: { _count: { select: { products: true } } } });
  if (m && m._count.products === 0 && m.isActive) {
    await prisma.manufacturer.update({ where: { id: m.id }, data: { isActive: false } });
    console.log(`Manufacturer "${name}" has no products left and was set to inactive.`);
  }
}

console.log(`\n${report.products} products: ${report.texts} translations, ${report.specs} specification sets, ${report.images} images and ${report.documents} documents added (${report.reused} files reused), ${report.related} related-product links.`);
if (report.failed.length) console.log(`Problems (${report.failed.length}):\n  ${report.failed.join("\n  ")}`);
await prisma.$disconnect();

import { z } from "zod";
import { FLAT_SLUG_PATTERN } from "@fermeditech/shared";
import { prisma, type Tx } from "../../core/db.js";
import { sanitizeRichText } from "../../core/sanitize.js";
import { publicUrl, signedUrl, variantUrls } from "../../core/storage.js";

export const AVAILABILITY = ["IN_STOCK", "LIMITED_STOCK", "OUT_OF_STOCK", "ON_REQUEST", "RENTAL_ONLY", "COMING_SOON", "DISCONTINUED"] as const;
export const DOC_TYPES = ["MANUAL", "DATASHEET", "CERTIFICATE", "BROCHURE", "OTHER"] as const;
export const RELATION_TYPES = ["RELATED", "ACCESSORY", "SPARE_PART", "COMPATIBLE", "VARIANT"] as const;

const slug = z.string().trim().min(1).max(160).regex(FLAT_SLUG_PATTERN, "Use lower-case letters, numbers and hyphens");
const seo = z
  .object({ title: z.string().trim().max(70).default(""), description: z.string().trim().max(170).default(""), robots: z.enum(["index,follow", "noindex,follow", "noindex,nofollow"]).default("index,follow") })
  .default({ title: "", description: "", robots: "index,follow" });

export const productCoreInput = z.object({
  manufacturerId: z.uuid(),
  categoryId: z.uuid(),
  modelNumber: z.string().trim().max(80).nullable().default(null),
  sku: z.string().trim().max(60).nullable().default(null).transform((v) => v || null),
  availability: z.enum(AVAILABILITY),
  isCatalogueListed: z.boolean(),
  saleEnabled: z.boolean(),
  rentalEnabled: z.boolean(),
  maintenanceEnabled: z.boolean(),
  isFeatured: z.boolean(),
  isActive: z.boolean(),
});

export const productTranslationInput = z.object({
  name: z.string().trim().min(1).max(160),
  /** Managed by the server: empty keeps the current address, or makes one from the name. */
  slug: slug.or(z.literal("")).default(""),
  shortDescription: z.string().trim().max(300).default(""),
  fullDescription: z.string().max(50_000).default(""),
  keyFeatures: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  intendedUse: z.string().trim().max(2000).default(""),
  safetyInfo: z.string().trim().max(4000).default(""),
  warrantyInfo: z.string().trim().max(2000).default(""),
  seo,
});

export const translationData = (t: z.infer<typeof productTranslationInput>) => ({
  name: t.name,
  slug: t.slug,
  shortDescription: t.shortDescription || null,
  fullDescription: t.fullDescription ? sanitizeRichText(t.fullDescription) : null,
  keyFeatures: t.keyFeatures,
  intendedUse: t.intendedUse || null,
  safetyInfo: t.safetyInfo || null,
  warrantyInfo: t.warrantyInfo || null,
  seo: t.seo,
});

/** Translation completeness: name, short description, primary image. (Slug and SEO are managed by the server.) */
export function productCompleteness(t: { name: string; slug: string; shortDescription: string | null; seo: unknown } | undefined, hasImage: boolean) {
  if (!t) return { percent: 0, missing: ["translation"] };
  const checks: Record<string, boolean> = { name: Boolean(t.name), shortDescription: Boolean(t.shortDescription), image: hasImage };
  const missing = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
  return { percent: Math.round(((3 - missing.length) / 3) * 100), missing };
}

export const productPath = (locale: string, slug: string) => `/${locale}/${locale === "nl" ? "producten" : "products"}/${slug}`;
export const categoryPath = (locale: string, slug: string) => `/${locale}/${locale === "nl" ? "producten" : "products"}/c/${slug}`;

export function mediaUrls(m: { storageKey: string; visibility: string; variants: unknown; width: number | null; height: number | null; altText: unknown }, locale: string) {
  const variants = variantUrls(m.visibility, m.variants);
  const url = m.visibility === "PUBLIC" ? publicUrl(m.storageKey) : signedUrl(m.storageKey);
  const set = (prefix: string) => Object.entries(variants).filter(([k]) => (prefix ? k.startsWith(prefix) : /^\d+$/.test(k))).map(([k, u]) => `${u} ${k.slice(prefix.length)}w`).join(", ");
  return {
    url,
    srcSet: set(""),
    /** Same widths as AVIF; empty for files uploaded before AVIF variants existed. */
    avifSrcSet: set("avif-"),
    small: variants["480"] ?? url,
    large: variants["1600"] ?? variants["960"] ?? url,
    width: m.width,
    height: m.height,
    alt: ((m.altText ?? {}) as Record<string, string>)[locale] ?? "",
  };
}

/** Where a product is shown publicly in `locale`: active, in the catalogue, and with a text in that language. */
export function liveProductWhere(locale: string) {
  return { isActive: true, isCatalogueListed: true, translations: { some: { locale } } };
}

/** Whether a loaded product is shown publicly (in the catalogue). */
export const isProductLive = (p: { isActive: boolean; isCatalogueListed: boolean }) => p.isActive && p.isCatalogueListed;

/** The current file of a document, as a public URL (or signed URL for private documents). */
export function currentFile(doc: { visibility: string; versions: { isCurrent: boolean; version: number; media: { storageKey: string; mimeType: string; sizeBytes: number } }[] }) {
  const v = doc.versions.find((x) => x.isCurrent) ?? doc.versions.sort((a, b) => b.version - a.version)[0];
  if (!v) return null;
  return {
    url: doc.visibility === "PUBLIC" ? publicUrl(v.media.storageKey) : signedUrl(v.media.storageKey),
    version: v.version,
    mimeType: v.media.mimeType,
    sizeBytes: v.media.sizeBytes,
  };
}


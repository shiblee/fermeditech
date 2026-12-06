// The product content data (prisma/content/products.ts) must fit the catalogue: every product and related
// product exists in the seed, texts pass the admin's own validation, specification values match their types.
import { describe, expect, it } from "vitest";
import { productTranslationInput } from "../src/modules/catalogue/service.js";
import { ATTRIBUTES, PRODUCTS } from "../prisma/seed/catalogue.js";
import { PRODUCT_CONTENT } from "../prisma/content/products.js";

const seeded = new Set(PRODUCTS.map((p) => p.name));
const types = new Map<string, string>(ATTRIBUTES.map((a) => [a.key, a.dataType]));

describe("product content", () => {
  it("covers every seeded product once", () => {
    const keys = PRODUCT_CONTENT.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...seeded].filter((n) => !keys.includes(n))).toEqual([]);
    expect(keys.filter((k) => !seeded.has(k))).toEqual([]);
  });

  it("has unique SKUs in the FMT-<brand>-<model> scheme", () => {
    const skus = PRODUCT_CONTENT.map((c) => c.sku);
    expect(new Set(skus).size).toBe(skus.length);
    for (const s of skus) expect(s).toMatch(/^FMT-[A-Z]{3}-[A-Z0-9]+$/);
  });

  it("has Dutch and English texts the admin would accept", () => {
    for (const c of PRODUCT_CONTENT) {
      for (const locale of ["nl", "en"] as const) {
        const r = productTranslationInput.safeParse({ ...c[locale], seo: {} });
        expect(r.success, `${c.key} (${locale}): ${r.error?.message}`).toBe(true);
        expect(c[locale].shortDescription, c.key).not.toBe("");
        expect(c[locale].fullDescription, c.key).toMatch(/^<p>/);
      }
    }
  });

  it("uses known specification types with values of the right kind, without words in text values", () => {
    for (const c of PRODUCT_CONTENT) {
      for (const [key, value] of Object.entries(c.specs)) {
        const t = types.get(key);
        expect(t, `${c.key}: ${key}`).toBeDefined();
        expect(typeof value, `${c.key}: ${key}`).toBe(t === "NUMBER" ? "number" : t === "BOOLEAN" ? "boolean" : "string");
        // Text values are shown unchanged in both languages.
        if (typeof value === "string") expect(value.replace(/L\/min|ml\/min|ml|h|max\.|AirBelt/g, ""), `${c.key}: ${key}`).not.toMatch(/[a-z]{2,}/i);
      }
    }
  });

  it("links related products that exist, and takes files from https addresses", () => {
    for (const c of PRODUCT_CONTENT) {
      for (const r of c.related) expect(seeded.has(r.key), `${c.key} → ${r.key}`).toBe(true);
      for (const u of [...c.images, ...c.documents.map((d) => d.url)]) expect(u, c.key).toMatch(/^https:\/\//);
      expect(c.sources.length, c.key).toBeGreaterThan(0);
    }
  });
});

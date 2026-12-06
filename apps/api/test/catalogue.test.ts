import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { app, signIn, adminUser } from "./helpers.js";
import { slugify } from "@fermeditech/shared";
import { PRODUCTS } from "../prisma/seed/catalogue.js";

type Client = Awaited<ReturnType<typeof signIn>>;
let pm: Client; // product manager

const idBySlug = async (slug: string) => (await prisma.productTranslation.findUniqueOrThrow({ where: { locale_slug: { locale: "nl", slug } } })).productId;
const publicList = (q: Record<string, string>) => request(app).get("/api/public/catalogue/products").query(q);

beforeAll(async () => {
  // Reset fixtures this suite touches so repeated runs start from the seeded state.
  await prisma.stockMovement.deleteMany({});
  await prisma.inventoryUnit.deleteMany({});
  await prisma.productAttributeValue.deleteMany({});
  await prisma.product.deleteMany({ where: { sku: { startsWith: "TEST-" } } });
  await prisma.product.updateMany({ data: { isActive: false, saleEnabled: false, rentalEnabled: false } });
  for (const p of PRODUCTS) {
    const t = await prisma.productTranslation.findUnique({ where: { locale_slug: { locale: "nl", slug: slugify(p.name) } } });
    if (t) await prisma.product.update({ where: { id: t.productId }, data: { availability: p.availability } });
  }
  pm = await signIn("pm@cat.test.local", await adminUser("pm@cat.test.local"));
});
afterAll(async () => {
  await prisma.$disconnect();
});

const setActive = (ids: string[], value: boolean) => pm.send("post", "/api/admin/products/bulk", { action: "active", ids, value });

describe("active switch", () => {
  it("shows a product on the website only while it is active", async () => {
    const id = await idBySlug("inogen-one-g5");
    expect((await publicList({ locale: "nl" })).body.total).toBe(0);
    expect((await setActive([id], true)).status).toBe(200);
    for (const locale of ["nl", "en"]) {
      expect((await publicList({ locale })).body.items.map((p: { slug: string }) => p.slug)).toContain("inogen-one-g5");
    }
    expect((await request(app).get("/api/public/catalogue/products/inogen-one-g5").query({ locale: "en" })).status).toBe(200);
  });

  it("shows the catalogue menu item only once a product is active", async () => {
    const site = await request(app).get("/api/public/site").query({ locale: "nl" });
    expect(JSON.stringify(site.body.menus.header)).toContain("/nl/producten");
  });

  it("can be switched from the product page, and deactivating takes the product offline everywhere", async () => {
    const id = await idBySlug("inogen-one-g5");
    const p = await prisma.product.findUniqueOrThrow({ where: { id } });
    const core = { manufacturerId: p.manufacturerId, categoryId: p.categoryId, modelNumber: null, sku: null, availability: p.availability, isCatalogueListed: true, saleEnabled: false, rentalEnabled: false, maintenanceEnabled: true, isFeatured: false };
    expect((await pm.send("put", `/api/admin/products/${id}`, { ...core, isActive: false })).status).toBe(200);
    expect((await publicList({ locale: "nl" })).body.total).toBe(0);
    expect((await request(app).get("/api/public/catalogue/products/inogen-one-g5").query({ locale: "nl" })).status).toBe(404);
    expect((await pm.get("/api/admin/products?active=0")).body.items.some((x: { id: string }) => x.id === id)).toBe(true);
    expect((await pm.send("put", `/api/admin/products/${id}`, { ...core, isActive: true })).status).toBe(200);
    expect((await pm.get("/api/admin/products?active=1")).body.items.map((x: { id: string }) => x.id)).toEqual([id]);
  });
});

describe("admin list filters", () => {
  it("takes several values per filter and counts the products behind each option", async () => {
    const [a, b] = await Promise.all(["inogen-one-g5", "visionaire-5"].map(idBySlug));
    const pa = await prisma.product.findUniqueOrThrow({ where: { id: a! } });
    const pb = await prisma.product.findUniqueOrThrow({ where: { id: b! } });
    const both = await pm.get(`/api/admin/products?manufacturerId=${pa.manufacturerId},${pb.manufacturerId}&pageSize=100`);
    expect(both.status).toBe(200);
    expect(both.body.items.map((x: { id: string }) => x.id)).toEqual(expect.arrayContaining([a, b]));
    const total = await prisma.product.count({ where: { manufacturerId: { in: [pa.manufacturerId, pb.manufacturerId] } } });
    expect(both.body.total).toBe(total);
    // The manufacturer counts ignore the manufacturer filter itself, so every maker keeps its number.
    expect(both.body.facets.manufacturerId[pa.manufacturerId]).toBe(await prisma.product.count({ where: { manufacturerId: pa.manufacturerId } }));
    // Ticking both statuses is the same as no status filter.
    expect((await pm.get(`/api/admin/products?active=1,0&pageSize=1`)).body.total).toBe(await prisma.product.count());
    expect((await pm.get(`/api/admin/products?active=yes`)).status).toBe(400);
  });

  it("has no delete or restore (products, categories, manufacturers, specifications)", async () => {
    const id = await idBySlug("inogen-one-g5");
    expect((await pm.send("delete", `/api/admin/products/${id}`)).status).toBe(404);
    expect((await pm.send("post", `/api/admin/products/${id}/restore`, {})).status).toBe(404);
    const p = await prisma.product.findUniqueOrThrow({ where: { id } });
    const attr = await prisma.productAttribute.findFirstOrThrow();
    expect((await pm.send("delete", `/api/admin/categories/${p.categoryId}`)).status).toBe(404);
    expect((await pm.send("delete", `/api/admin/manufacturers/${p.manufacturerId}`)).status).toBe(404);
    expect((await pm.send("delete", `/api/admin/attributes/${attr.id}`)).status).toBe(404);
  });
});

describe("addresses (slugs) are managed by the server", () => {
  it("makes a unique slug from the name and keeps it when the name changes", async () => {
    const existing = await prisma.product.findFirstOrThrow({ include: { translations: true } });
    const nl = existing.translations.find((t) => t.locale === "nl")!;
    const created = await pm.send("post", "/api/admin/products", { manufacturerId: existing.manufacturerId, categoryId: existing.categoryId, locale: "nl", name: nl.name });
    expect(created.status).toBe(201);
    try {
      const t = await prisma.productTranslation.findUniqueOrThrow({ where: { productId_locale: { productId: created.body.id, locale: "nl" } } });
      expect(t.slug).toBe(`${nl.slug}-2`);
      const saved = await pm.send("put", `/api/admin/products/${created.body.id}/translations/nl`, { name: "Renamed product" });
      expect(saved.status).toBe(200);
      expect((await prisma.productTranslation.findUniqueOrThrow({ where: { id: t.id } })).slug).toBe(`${nl.slug}-2`);
      const en = await pm.send("put", `/api/admin/products/${created.body.id}/translations/en`, { name: "Slug test product" });
      expect(en.status).toBe(200);
      expect((await prisma.productTranslation.findUniqueOrThrow({ where: { productId_locale: { productId: created.body.id, locale: "en" } } })).slug).toBe("slug-test-product");
    } finally {
      await prisma.product.delete({ where: { id: created.body.id } });
    }
  });

  it("hides an inactive category on the website and orders categories like the Products menu", async () => {
    const list = async () => (await request(app).get("/api/public/catalogue/categories").query({ locale: "nl" })).body.items as { id: string; slug: string }[];
    const before = await list();
    const cat = await prisma.categoryTranslation.findUniqueOrThrow({ where: { locale_slug: { locale: "nl", slug: "vulsystemen" } } });
    const all = await pm.get("/api/admin/categories");
    const row = all.body.items.find((c: { id: string }) => c.id === cat.categoryId);
    expect((await pm.send("put", `/api/admin/categories/${cat.categoryId}`, { ...row, isActive: false })).status).toBe(200);
    try {
      expect((await list()).map((c) => c.id)).not.toContain(cat.categoryId);
    } finally {
      await pm.send("put", `/api/admin/categories/${cat.categoryId}`, { ...row, isActive: true });
    }
    expect((await list()).map((c) => c.id)).toEqual(before.map((c) => c.id));
    const menu = await prisma.menuItem.findMany({ where: { menu: { key: "header" }, linkType: "CATEGORY" }, orderBy: { sortOrder: "asc" } });
    const inMenu = before.filter((c) => menu.some((m) => m.categoryId === c.id)).map((c) => c.id);
    expect(inMenu).toEqual(menu.map((m) => m.categoryId).filter((id) => inMenu.includes(id!)));
  });

  it("makes the internal key of a specification from its English label and keeps it", async () => {
    const r = await pm.send("post", "/api/admin/attributes", { dataType: "NUMBER", unit: "Wh", group: "battery", labels: { en: "Test battery capacity", nl: "Test accucapaciteit" } });
    expect(r.status).toBe(201);
    const again = await pm.send("post", "/api/admin/attributes", { dataType: "NUMBER", unit: "Wh", group: "battery", labels: { en: "Test battery capacity", nl: "Test accucapaciteit 2" } });
    try {
      expect((await prisma.productAttribute.findUniqueOrThrow({ where: { id: r.body.id } })).key).toBe("test_battery_capacity");
      expect((await prisma.productAttribute.findUniqueOrThrow({ where: { id: again.body.id } })).key).toBe("test_battery_capacity_2");
      expect((await pm.send("put", `/api/admin/attributes/${r.body.id}`, { dataType: "NUMBER", unit: "Wh", group: "battery", labels: { en: "Renamed", nl: "Hernoemd" } })).status).toBe(200);
      expect((await prisma.productAttribute.findUniqueOrThrow({ where: { id: r.body.id } })).key).toBe("test_battery_capacity");
      const list = await pm.get("/api/admin/attributes");
      expect(list.body.items[0]).not.toHaveProperty("key");
    } finally {
      await prisma.productAttribute.deleteMany({ where: { id: { in: [r.body.id, again.body.id] } } });
    }
  });

  it("does the same for categories", async () => {
    const r = await pm.send("post", "/api/admin/categories", { translations: { nl: { name: "Accessoires" }, en: { name: "Slug test category" } } });
    expect(r.status).toBe(201);
    try {
      const ts = await prisma.categoryTranslation.findMany({ where: { categoryId: r.body.id }, orderBy: { locale: "asc" } });
      expect(ts.map((t) => t.slug)).toEqual(["slug-test-category", "accessoires-2"]);
    } finally {
      await prisma.categoryTranslation.deleteMany({ where: { categoryId: r.body.id } });
      await prisma.category.delete({ where: { id: r.body.id } });
    }
  });
});

describe("public listing", () => {
  beforeAll(async () => {
    await setActive(await Promise.all(["gce-zen-o", "invacare-solo2", "visionaire-5"].map(idBySlug)), true);
    await prisma.product.update({ where: { id: await idBySlug("gce-zen-o") }, data: { rentalEnabled: true } });
  });

  it("filters by category, manufacturer, availability, purpose and search", async () => {
    const all = await publicList({ locale: "nl" });
    expect(all.body.total).toBe(4);
    expect((await publicList({ locale: "nl", category: "draagbare-zuurstofconcentratoren" })).body.total).toBe(3);
    expect((await publicList({ locale: "nl", manufacturer: "inogen" })).body.total).toBe(1);
    expect((await publicList({ locale: "nl", availability: "LIMITED_STOCK" })).body.items[0].slug).toBe("invacare-solo2");
    expect((await publicList({ locale: "nl", available: "rental" })).body.items.map((p: { slug: string }) => p.slug)).toEqual(["gce-zen-o"]);
    expect((await publicList({ locale: "nl", q: "zen" })).body.total).toBe(1);
    expect((await publicList({ locale: "nl", category: "bestaat-niet" })).status).toBe(404);
    const facets = all.body.facets.manufacturers.map((m: { slug: string }) => m.slug);
    expect(facets).toEqual(expect.arrayContaining(["inogen", "invacare", "gce-healthcare", "caire"]));
  });

  it("leaves an inactive manufacturer out of the website's manufacturer filter", async () => {
    const inogen = await prisma.manufacturer.findFirstOrThrow({ where: { slug: "inogen" } });
    const all = await pm.get("/api/admin/manufacturers");
    expect(all.body.items.find((m: { id: string }) => m.id === inogen.id).isActive).toBe(true);
    expect((await pm.send("put", `/api/admin/manufacturers/${inogen.id}`, { name: inogen.name, isActive: false })).status).toBe(200);
    try {
      const facets = (await publicList({ locale: "nl" })).body.facets.manufacturers.map((m: { slug: string }) => m.slug);
      expect(facets).not.toContain("inogen");
    } finally {
      await pm.send("put", `/api/admin/manufacturers/${inogen.id}`, { name: inogen.name, isActive: true });
    }
    expect((await publicList({ locale: "nl" })).body.facets.manufacturers.map((m: { slug: string }) => m.slug)).toContain("inogen");
  });

  it("lists active repair-only equipment in the supported list without linking it", async () => {
    const id = await idBySlug("angelbiss-freeair-5l");
    await setActive([id], true);
    const r = await request(app).get("/api/public/catalogue/supported").query({ locale: "nl" });
    const item = r.body.items.find((i: { name: string }) => i.name === "AngelBiss FreeAir 5L");
    expect(item).toBeTruthy();
    expect(item.path).toBeNull();
  });
});

describe("specifications", () => {
  it("shows every specification value that is set", async () => {
    const id = await idBySlug("visionaire-5");
    const weight = await prisma.productAttribute.findUniqueOrThrow({ where: { key: "weight" } });
    let detail = await request(app).get("/api/public/catalogue/products/visionaire-5").query({ locale: "nl" });
    expect(detail.body.product.specs).toEqual([]);
    expect((await pm.send("put", `/api/admin/products/${id}/specs`, { specs: [{ attributeId: weight.id, value: "13,6" }] })).status).toBe(200);
    detail = await request(app).get("/api/public/catalogue/products/visionaire-5").query({ locale: "nl" });
    expect(detail.body.product.specs[0]).toMatchObject({ label: "Gewicht", value: 13.6, unit: "kg" });
  });
});

describe("inventory", () => {
  it("tracks units and stock movements per product (availability itself is set by hand)", async () => {
    const id = await idBySlug("gce-zen-o");
    const before = (await prisma.product.findUniqueOrThrow({ where: { id } })).availability;
    const im = await signIn("im@cat.test.local", await adminUser("im@cat.test.local"));
    const u1 = await im.send("post", "/api/admin/inventory/units", { productId: id, serialNumber: "ZEN-001", purpose: "LOAN" });
    expect(u1.status).toBe(201);
    await im.send("post", "/api/admin/inventory/units", { productId: id, serialNumber: "ZEN-002", purpose: "LOAN" });
    await im.send("put", `/api/admin/inventory/units/${u1.body.id}`, { condition: "IN_MAINTENANCE" });
    expect(await prisma.stockMovement.count({ where: { unitId: u1.body.id } })).toBe(2);
    expect((await prisma.product.findUniqueOrThrow({ where: { id } })).availability).toBe(before); // units no longer change it
    expect((await im.send("post", "/api/admin/inventory/units", { productId: id, serialNumber: "ZEN-002", purpose: "LOAN" })).status).toBe(409);
  });

  it("never exposes inventory publicly", async () => {
    expect((await request(app).get("/api/admin/inventory/units")).status).toBe(401);
    const detail = await request(app).get("/api/public/catalogue/products/gce-zen-o").query({ locale: "nl" });
    expect(JSON.stringify(detail.body)).not.toMatch(/ZEN-00|serial/i);
  });
});

describe("CSV", () => {
  it("imports with a dry run (there is no export)", async () => {
    expect((await pm.get("/api/admin/products/export/csv")).status).toBe(404);
    const header = "sku,manufacturer,category_slug_nl,model_number,availability,sale_enabled,rental_enabled,maintenance_enabled,catalogue_listed,name_nl,slug_nl,short_description_nl,name_en,slug_en,short_description_en";
    const bad = await pm.send("post", "/api/admin/products/import", { csv: `${header}\nTEST-1,Nobody,vulsystemen,,IN_STOCK,true,false,true,true,X,x,,,,`, dryRun: true });
    expect(bad.body.summary.errors).toBe(1);
    const good = `${header}\nTEST-2,Inogen,draagbare-zuurstofconcentratoren,G6,ON_REQUEST,true,false,true,true,Inogen Test,inogen-test,"Test, met komma",Inogen Test,inogen-test,Test`;
    const dry = await pm.send("post", "/api/admin/products/import", { csv: good, dryRun: true });
    expect(dry.body.summary).toEqual({ create: 1, update: 0, errors: 0 });
    expect(await prisma.product.count({ where: { sku: "TEST-2" } })).toBe(0);
    expect((await pm.send("post", "/api/admin/products/import", { csv: good, dryRun: false })).status).toBe(200);
    const created = await prisma.product.findUniqueOrThrow({ where: { sku: "TEST-2" }, include: { translations: true } });
    expect(created.isActive).toBe(false); // imported products start inactive
    expect(created.translations.find((t) => t.locale === "nl")?.shortDescription).toBe("Test, met komma");
  });
});

describe("certificates", () => {
  it("shows published, public, unexpired certificates only, and keeps them out of the Document library list", async () => {
    const media = await prisma.media.create({ data: { originalName: "cert-test.pdf", mimeType: "application/pdf", sizeBytes: 1000, storageKey: `test/cert-${Date.now()}.pdf`, visibility: "PUBLIC", checksum: "test", scanStatus: "CLEAN" } });
    const make = (en: string, extra: object = {}) => prisma.document.create({ data: { type: "CERTIFICATE", visibility: "PUBLIC", title: { en, nl: en }, status: "PUBLISHED", versions: { create: { version: 1, mediaId: media.id, isCurrent: true } }, ...extra } });
    const docs = [await make("CertTest valid", { expiresAt: new Date(Date.now() + 86_400_000) }), await make("CertTest expired", { expiresAt: new Date(Date.now() - 86_400_000) }), await make("CertTest draft", { status: "DRAFT" })];
    try {
      const pub = await request(app).get("/api/public/catalogue/certificates?locale=en");
      expect(pub.status).toBe(200);
      const titles = pub.body.items.map((x: { title: string }) => x.title).filter((t: string) => t.startsWith("CertTest"));
      expect(titles).toEqual(["CertTest valid"]);
      const admin = await signIn("certs@catalogue.test.local", await adminUser("certs@catalogue.test.local"));
      const lib = await admin.get("/api/admin/documents?excludeType=CERTIFICATE&pageSize=100");
      expect(lib.body.items.some((d: { type: string }) => d.type === "CERTIFICATE")).toBe(false);
      const certs = await admin.get("/api/admin/documents?type=CERTIFICATE&q=CertTest");
      expect(certs.body.items).toHaveLength(3);
    } finally {
      await prisma.documentVersion.deleteMany({ where: { documentId: { in: docs.map((d) => d.id) } } });
      await prisma.document.deleteMany({ where: { id: { in: docs.map((d) => d.id) } } });
      await prisma.media.delete({ where: { id: media.id } });
    }
  });
});

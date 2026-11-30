import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { app, signIn, staffUser } from "./helpers.js";
import { slugify } from "@fermeditech/shared";
import { PRODUCTS } from "../prisma/seed/catalogue.js";

type Client = Awaited<ReturnType<typeof signIn>>;
let pm: Client; // product manager
let tr: Client; // translator

const idBySlug = async (slug: string) => (await prisma.productTranslation.findUniqueOrThrow({ where: { locale_slug: { locale: "nl", slug } } })).productId;
const publicList = (q: Record<string, string>) => request(app).get("/api/public/catalogue/products").query(q);

beforeAll(async () => {
  // Reset fixtures this suite touches so repeated runs start from the seeded state.
  await prisma.stockMovement.deleteMany({});
  await prisma.inventoryUnit.deleteMany({});
  await prisma.productAttributeValue.deleteMany({});
  await prisma.product.deleteMany({ where: { sku: { startsWith: "TEST-" } } });
  await prisma.product.updateMany({ data: { needsVerification: true, availabilityMode: "MANUAL", deletedAt: null, saleEnabled: false, rentalEnabled: false } });
  await prisma.productTranslation.updateMany({ data: { status: "DRAFT" } });
  for (const p of PRODUCTS) {
    const t = await prisma.productTranslation.findUnique({ where: { locale_slug: { locale: "nl", slug: slugify(p.name) } } });
    if (t) await prisma.product.update({ where: { id: t.productId }, data: { availability: p.availability } });
  }
  pm = await signIn("pm@cat.test.local", await staffUser("pm@cat.test.local", "product_manager"));
  tr = await signIn("tr@cat.test.local", await staffUser("tr@cat.test.local", "translator"));
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("verification gate (D6)", () => {
  it("refuses to publish an unverified product", async () => {
    const id = await idBySlug("inogen-one-g5");
    const r = await pm.send("post", `/api/admin/products/${id}/translations/nl/transition`, { to: "PUBLISHED" });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("VERIFICATION_REQUIRED");
    expect((await publicList({ locale: "nl" })).body.total).toBe(0);
  });

  it("does not let translators change language-neutral data or verify", async () => {
    const id = await idBySlug("inogen-one-g5");
    expect((await tr.send("put", `/api/admin/products/${id}`, {})).status).toBe(403);
    expect((await tr.send("post", `/api/admin/products/${id}/verify`, { verified: true })).status).toBe(403);
  });

  it("publishes per language after verification and never serves the other language", async () => {
    const id = await idBySlug("inogen-one-g5");
    expect((await pm.send("post", `/api/admin/products/${id}/verify`, { verified: true })).status).toBe(200);
    expect((await pm.send("post", `/api/admin/products/${id}/translations/nl/transition`, { to: "PUBLISHED" })).status).toBe(200);
    const nl = await publicList({ locale: "nl" });
    expect(nl.body.items.map((p: { slug: string }) => p.slug)).toContain("inogen-one-g5");
    expect((await publicList({ locale: "en" })).body.total).toBe(0);
    const en = await request(app).get("/api/public/catalogue/products/inogen-one-g5").query({ locale: "en" });
    expect(en.status).toBe(404);
    expect(en.body.availableIn[0]).toMatchObject({ locale: "nl", path: "/nl/producten/inogen-one-g5" });
  });

  it("shows the catalogue menu item only once a product is live", async () => {
    const site = await request(app).get("/api/public/site").query({ locale: "nl" });
    expect(JSON.stringify(site.body.menus.header)).toContain("/nl/producten");
    const en = await request(app).get("/api/public/site").query({ locale: "en" });
    expect(JSON.stringify(en.body.menus.header)).not.toContain("/en/products");
  });

  it("withdrawing verification takes the product offline everywhere", async () => {
    const id = await idBySlug("inogen-one-g5");
    await pm.send("post", `/api/admin/products/${id}/verify`, { verified: false });
    expect((await publicList({ locale: "nl" })).body.total).toBe(0);
    await pm.send("post", `/api/admin/products/${id}/verify`, { verified: true });
    await pm.send("post", `/api/admin/products/${id}/translations/nl/transition`, { to: "PUBLISHED" });
  });
});

describe("public listing", () => {
  beforeAll(async () => {
    for (const slug of ["gce-zen-o", "invacare-solo2", "visionaire-5"]) {
      const id = await idBySlug(slug);
      await pm.send("post", `/api/admin/products/${id}/verify`, { verified: true });
      await pm.send("post", `/api/admin/products/${id}/translations/nl/transition`, { to: "PUBLISHED" });
    }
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

  it("lists verified repair-only equipment in the supported list without linking it", async () => {
    const id = await idBySlug("angelbiss-freeair-5l");
    await pm.send("post", `/api/admin/products/${id}/verify`, { verified: true });
    const r = await request(app).get("/api/public/catalogue/supported").query({ locale: "nl" });
    const item = r.body.items.find((i: { name: string }) => i.name === "AngelBiss FreeAir 5L");
    expect(item).toBeTruthy();
    expect(item.path).toBeNull();
  });
});

describe("specifications", () => {
  it("shows only verified values, and verification needs a source document", async () => {
    const id = await idBySlug("visionaire-5");
    const weight = await prisma.productAttribute.findUniqueOrThrow({ where: { key: "weight" } });
    const bad = await pm.send("put", `/api/admin/products/${id}/specs`, { specs: [{ attributeId: weight.id, value: "13,6", verified: true }] });
    expect(bad.status).toBe(400);
    const doc = await prisma.document.create({ data: { type: "MANUAL", title: { nl: "Test" }, status: "PUBLISHED" } });
    expect((await pm.send("put", `/api/admin/products/${id}/specs`, { specs: [{ attributeId: weight.id, value: "13,6", verified: false }] })).status).toBe(200);
    let detail = await request(app).get("/api/public/catalogue/products/visionaire-5").query({ locale: "nl" });
    expect(detail.body.product.specs).toEqual([]);
    expect((await pm.send("put", `/api/admin/products/${id}/specs`, { specs: [{ attributeId: weight.id, value: "13,6", verified: true, sourceDocId: doc.id }] })).status).toBe(200);
    detail = await request(app).get("/api/public/catalogue/products/visionaire-5").query({ locale: "nl" });
    expect(detail.body.product.specs[0]).toMatchObject({ label: "Gewicht", value: 13.6, unit: "kg" });
  });
});

describe("inventory", () => {
  it("derives public availability from available units", async () => {
    const id = await idBySlug("gce-zen-o");
    const p = await prisma.product.findUniqueOrThrow({ where: { id } });
    const core = { manufacturerId: p.manufacturerId, categoryId: p.categoryId, modelNumber: null, sku: null, udiDi: null, availability: "IN_STOCK", availabilityMode: "INVENTORY", isCatalogueListed: true, saleEnabled: false, rentalEnabled: true, maintenanceEnabled: true, isFeatured: false, sortOrder: 0, lowStockThreshold: 1 };
    expect((await pm.send("put", `/api/admin/products/${id}`, core)).status).toBe(200);
    expect((await prisma.product.findUniqueOrThrow({ where: { id } })).availability).toBe("OUT_OF_STOCK");
    const im = await signIn("im@cat.test.local", await staffUser("im@cat.test.local", "inventory_manager"));
    const u1 = await im.send("post", "/api/admin/inventory/units", { productId: id, serialNumber: "ZEN-001", purpose: "RENTAL" });
    expect(u1.status).toBe(201);
    expect((await prisma.product.findUniqueOrThrow({ where: { id } })).availability).toBe("LIMITED_STOCK");
    await im.send("post", "/api/admin/inventory/units", { productId: id, serialNumber: "ZEN-002", purpose: "RENTAL" });
    expect((await prisma.product.findUniqueOrThrow({ where: { id } })).availability).toBe("IN_STOCK");
    await im.send("put", `/api/admin/inventory/units/${u1.body.id}`, { condition: "RENTED", warehouseId: null });
    expect((await prisma.product.findUniqueOrThrow({ where: { id } })).availability).toBe("LIMITED_STOCK");
    expect(await prisma.stockMovement.count({ where: { unitId: u1.body.id } })).toBe(2);
    expect((await im.send("post", "/api/admin/inventory/units", { productId: id, serialNumber: "ZEN-002", purpose: "RENTAL" })).status).toBe(409);
    expect((await pm.send("delete", `/api/admin/products/${id}`)).status).toBe(409);
  });

  it("never exposes inventory publicly", async () => {
    expect((await request(app).get("/api/admin/inventory/units")).status).toBe(401);
    const detail = await request(app).get("/api/public/catalogue/products/gce-zen-o").query({ locale: "nl" });
    expect(JSON.stringify(detail.body)).not.toMatch(/ZEN-00|serial|warehouse/i);
  });
});

describe("CSV", () => {
  it("exports with formula-injection protection and imports with a dry run", async () => {
    const id = await idBySlug("visionaire-5");
    await prisma.productTranslation.update({ where: { productId_locale: { productId: id, locale: "en" } }, data: { shortDescription: "=HYPERLINK(\"x\")" } });
    const exp = await pm.get("/api/admin/products/export/csv");
    expect(exp.status).toBe(200);
    expect(exp.text).toContain("sku,manufacturer,category_slug_nl");
    expect(exp.text).toContain("'=HYPERLINK");

    const header = "sku,manufacturer,category_slug_nl,model_number,availability,sale_enabled,rental_enabled,maintenance_enabled,catalogue_listed,name_nl,slug_nl,short_description_nl,name_en,slug_en,short_description_en";
    const bad = await pm.send("post", "/api/admin/products/import", { csv: `${header}\nTEST-1,Nobody,vulsystemen,,IN_STOCK,true,false,true,true,X,x,,,,`, dryRun: true });
    expect(bad.body.summary.errors).toBe(1);
    const good = `${header}\nTEST-2,Inogen,draagbare-zuurstofconcentratoren,G6,ON_REQUEST,true,false,true,true,Inogen Test,inogen-test,"Test, met komma",Inogen Test,inogen-test,Test`;
    const dry = await pm.send("post", "/api/admin/products/import", { csv: good, dryRun: true });
    expect(dry.body.summary).toEqual({ create: 1, update: 0, errors: 0 });
    expect(await prisma.product.count({ where: { sku: "TEST-2" } })).toBe(0);
    expect((await pm.send("post", "/api/admin/products/import", { csv: good, dryRun: false })).status).toBe(200);
    const created = await prisma.product.findUniqueOrThrow({ where: { sku: "TEST-2" }, include: { translations: true } });
    expect(created.needsVerification).toBe(true);
    expect(created.translations.find((t) => t.locale === "nl")?.shortDescription).toBe("Test, met komma");
  });
});

// Initial catalogue (docs/01-reference-audit.md §3–4). Facts from fermeditech.nl only.
// Every product is seeded as DRAFT + needsVerification (D6): nothing goes live until a
// Product Manager has checked names, categories and specifications against manufacturer documents.
import { slugify } from "@fermeditech/shared";
import { prisma } from "../../src/core/db.js";
import { snapshotVersion } from "../../src/modules/pages/service.js";

export const REFERENCE_BASE = "http://www.fermeditech.nl/wp-content/uploads/2025/07/";

export const CATEGORIES = [
  { key: "stationary", nl: ["Stationaire zuurstofconcentratoren", "stationaire-zuurstofconcentratoren"], en: ["Stationary oxygen concentrators", "stationary-oxygen-concentrators"] },
  { key: "portable", nl: ["Draagbare zuurstofconcentratoren", "draagbare-zuurstofconcentratoren"], en: ["Portable oxygen concentrators", "portable-oxygen-concentrators"] },
  { key: "cylinders", nl: ["Zuurstofcilinders", "zuurstofcilinders"], en: ["Oxygen cylinders", "oxygen-cylinders"] },
  { key: "filling", nl: ["Vulsystemen", "vulsystemen"], en: ["Oxygen filling systems", "oxygen-filling-systems"] },
  { key: "liquid", nl: ["Vloeibare zuurstof", "vloeibare-zuurstof"], en: ["Liquid oxygen systems", "liquid-oxygen-systems"] },
  { key: "accessories", nl: ["Accessoires", "accessoires"], en: ["Accessories", "accessories"] },
  { key: "parts", nl: ["Onderdelen", "onderdelen"], en: ["Spare parts", "spare-parts"] },
  { key: "other", nl: ["Overige medische apparatuur", "overige-medische-apparatuur"], en: ["Other medical equipment", "other-medical-equipment"] },
] as const;
type CatKey = (typeof CATEGORIES)[number]["key"];

const DESC: Record<CatKey, [string, string]> = {
  stationary: ["Stationaire zuurstofconcentrator van {m}.", "Stationary oxygen concentrator by {m}."],
  portable: ["Draagbare zuurstofconcentrator van {m}.", "Portable oxygen concentrator by {m}."],
  cylinders: ["Zuurstofcilinders van {m}.", "Oxygen cylinders by {m}."],
  filling: ["Zuurstofvulsysteem voor thuisgebruik van {m}.", "Home oxygen filling system by {m}."],
  liquid: ["Vloeibare-zuurstofsysteem van {m}.", "Liquid oxygen system by {m}."],
  accessories: ["Accessoire van {m}.", "Accessory by {m}."],
  parts: ["Onderdeel van {m}.", "Spare part by {m}."],
  other: ["Medisch hulpmiddel van {m}.", "Medical device by {m}."],
};

export interface ProductSeed {
  name: string;
  manufacturer: string;
  category: CatKey;
  availability: "IN_STOCK" | "LIMITED_STOCK" | "ON_REQUEST";
  catalogue: boolean;
  maintenance: boolean;
  image?: string;
  manual?: string;
  manualLocale?: "nl" | "en" | null;
}

export const PRODUCTS: ProductSeed[] = [
  { name: "VisionAire 5", manufacturer: "Caire", category: "stationary", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "Visionaire.jpg", manual: "Visionaire-NL.pdf", manualLocale: "nl" },
  { name: "Invacare Perfecto2 V", manufacturer: "Invacare", category: "stationary", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "invacare.jpg", manual: "DTEC012034_NL_UM_Perfecto2V_Gebruiksaanwijzing.pdf", manualLocale: "nl" },
  { name: "Invacare Platinum 9", manufacturer: "Invacare", category: "stationary", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "invacare-platinum.jpg", manual: "DTEC004264__zuurstof_-_platinum9.pdf", manualLocale: "nl" },
  { name: "Kröber O2 4.0", manufacturer: "Kröber", category: "stationary", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "krober.jpg", manual: "D.SPEC_.02.G-Krober-O2-Gebruiksaanwijzing_NL.pdf", manualLocale: "nl" },
  { name: "DeVilbiss Compact 525", manufacturer: "DeVilbiss", category: "stationary", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "Devilbiss-Compact-525.jpg", manual: "Devilbiss-Compact-525-handleiding.pdf", manualLocale: "nl" },
  { name: "Philips Respironics EverFlo", manufacturer: "Philips Respironics", category: "stationary", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "Philips-respironics-everflo.jpg", manual: "Philips-EverFlo-zuurstofconcentrator-handleiding.pdf", manualLocale: "nl" },
  { name: "AirSep Intensity 8 L / 10 L", manufacturer: "AirSep", category: "stationary", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "Airsep-Intensity.jpg", manual: "AirsepIntensity10UserManual.pdf", manualLocale: null },
  { name: "Inogen At Home", manufacturer: "Inogen", category: "stationary", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "Inogen-at-home.jpg", manual: "inogen-at-home-gebruiksaanwijzing.pdf", manualLocale: "nl" },
  { name: "Inogen One G5", manufacturer: "Inogen", category: "portable", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "inogen-g5.jpg", manual: "Inogen-G5-handleiding.pdf", manualLocale: "nl" },
  { name: "Inogen One G3", manufacturer: "Inogen", category: "portable", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "inogen-g3.jpg", manual: "G3-User-Manual-Yellow-LED-DU-web.pdf", manualLocale: "nl" },
  { name: "Inogen One G2", manufacturer: "Inogen", category: "portable", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "inogen-g2.jpg", manual: "inogen-one-g2-gebruiksaanwijzing-nederlands.pdf", manualLocale: "nl" },
  { name: "GCE Zen-O", manufacturer: "GCE Healthcare", category: "portable", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "GCE-Zen-O.jpg", manual: "GCE-Zen-O-handleiding.pdf", manualLocale: "nl" },
  { name: "SeQual Eclipse 5", manufacturer: "SeQual", category: "portable", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "Airsep-Sequal-eclipse-5.jpg", manual: "Airsep-Sequal-eclipse-5-handleiding.pdf", manualLocale: "nl" },
  { name: "Drive DeVilbiss iGo2", manufacturer: "Drive DeVilbiss", category: "portable", availability: "LIMITED_STOCK", catalogue: true, maintenance: true, image: "Devilbiss-drive-i-Go-2.jpg", manual: "DriveDevilbissiGo2UserManual.pdf", manualLocale: null },
  { name: "Invacare SOLO2", manufacturer: "Invacare", category: "portable", availability: "LIMITED_STOCK", catalogue: true, maintenance: true, image: "Invcare-Solo-2.jpg", manual: "INVACARE_TPO100B.pdf", manualLocale: null },
  { name: "AirSep Focus", manufacturer: "AirSep", category: "portable", availability: "LIMITED_STOCK", catalogue: true, maintenance: true, image: "Airsep-focus.jpg", manual: "Airsep-focus_Manual.pdf", manualLocale: null },
  { name: "DeVilbiss iFill", manufacturer: "DeVilbiss", category: "filling", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "DeVilbiss-iFill.jpg", manual: "DeVilbiss-iFill-handleiding.pdf", manualLocale: "nl" },
  { name: "Invacare HomeFill II", manufacturer: "Invacare", category: "filling", availability: "IN_STOCK", catalogue: true, maintenance: true, image: "Invacare-Homefill-2.jpg", manual: "invacare-homefill-2-handleiding.pdf", manualLocale: "nl" },
  { name: "HomeFill-cilinders", manufacturer: "Invacare", category: "cylinders", availability: "IN_STOCK", catalogue: true, maintenance: false, image: "Homefill-cilinders.jpg" },
  // Supported for maintenance/repair only (not offered for sale or rental on the reference site).
  { name: "Nidek Nuvo Lite", manufacturer: "GCE Healthcare", category: "stationary", availability: "ON_REQUEST", catalogue: false, maintenance: true },
  { name: "AngelBiss FreeAir 5L", manufacturer: "AngelBiss", category: "stationary", availability: "ON_REQUEST", catalogue: false, maintenance: true },
  { name: "DeVilbiss iGo", manufacturer: "DeVilbiss", category: "portable", availability: "ON_REQUEST", catalogue: false, maintenance: true },
  { name: "Caire vloeibare-zuurstofreservoirs en strollers", manufacturer: "Caire", category: "liquid", availability: "ON_REQUEST", catalogue: false, maintenance: true },
];

const ATTRIBUTES = [
  { key: "weight", dataType: "NUMBER", unit: "kg", group: "dimensions", isFilterable: true, labels: { nl: "Gewicht", en: "Weight" } },
  { key: "dimensions", dataType: "TEXT", unit: "cm", group: "dimensions", isFilterable: false, labels: { nl: "Afmetingen (h × b × d)", en: "Dimensions (h × w × d)" } },
  { key: "continuous_flow_max", dataType: "NUMBER", unit: "L/min", group: "oxygen", isFilterable: true, labels: { nl: "Maximale continue flow", en: "Maximum continuous flow" } },
  { key: "pulse_settings", dataType: "TEXT", unit: null, group: "oxygen", isFilterable: false, labels: { nl: "Pulse-instellingen", en: "Pulse settings" } },
  { key: "oxygen_concentration", dataType: "TEXT", unit: "%", group: "oxygen", isFilterable: false, labels: { nl: "Zuurstofconcentratie", en: "Oxygen concentration" } },
  { key: "battery_capacity", dataType: "NUMBER", unit: "Wh", group: "battery", isFilterable: false, labels: { nl: "Accucapaciteit", en: "Battery capacity" } },
  { key: "battery_runtime", dataType: "TEXT", unit: null, group: "battery", isFilterable: false, labels: { nl: "Gebruiksduur accu", en: "Battery runtime" } },
  { key: "power_consumption", dataType: "NUMBER", unit: "W", group: "power", isFilterable: false, labels: { nl: "Stroomverbruik", en: "Power consumption" } },
  { key: "noise_level", dataType: "NUMBER", unit: "dB(A)", group: "general", isFilterable: false, labels: { nl: "Geluidsniveau", en: "Noise level" } },
  { key: "faa_approved", dataType: "BOOLEAN", unit: null, group: "compliance", isFilterable: true, labels: { nl: "FAA-goedgekeurd", en: "FAA approved" } },
] as const;

export async function seedCatalogue() {
  // Categories
  const catIds: Record<string, string> = {};
  for (const [i, c] of CATEGORIES.entries()) {
    const existing = await prisma.categoryTranslation.findUnique({ where: { locale_slug: { locale: "nl", slug: c.nl[1] } } });
    if (existing) {
      catIds[c.key] = existing.categoryId;
      continue;
    }
    const cat = await prisma.category.create({
      data: {
        sortOrder: i * 10,
        translations: { create: [{ locale: "nl", name: c.nl[0], slug: c.nl[1], seo: {} }, { locale: "en", name: c.en[0], slug: c.en[1], seo: {} }] },
      },
    });
    catIds[c.key] = cat.id;
  }

  // Manufacturers
  const manuIds: Record<string, string> = {};
  for (const name of [...new Set(PRODUCTS.map((p) => p.manufacturer))]) {
    const m = await prisma.manufacturer.upsert({ where: { name }, create: { name, slug: slugify(name) }, update: {} });
    manuIds[name] = m.id;
  }

  // Specification definitions (no values: values must be verified per product)
  for (const [i, a] of ATTRIBUTES.entries()) {
    await prisma.productAttribute.upsert({ where: { key: a.key }, create: { ...a, sortOrder: i * 10, labels: a.labels }, update: {} });
  }

  // Products
  for (const [i, p] of PRODUCTS.entries()) {
    const slug = slugify(p.name);
    if (await prisma.productTranslation.findUnique({ where: { locale_slug: { locale: "nl", slug } } })) continue;
    const [nl, en] = DESC[p.category];
    await prisma.product.create({
      data: {
        manufacturerId: manuIds[p.manufacturer]!,
        categoryId: catIds[p.category]!,
        availability: p.availability,
        isCatalogueListed: p.catalogue,
        maintenanceEnabled: p.maintenance,
        needsVerification: true,
        sortOrder: i * 10,
        translations: {
          create: [
            { locale: "nl", name: p.name, slug, shortDescription: nl.replace("{m}", p.manufacturer), seo: {}, status: "DRAFT" },
            { locale: "en", name: p.name, slug, shortDescription: en.replace("{m}", p.manufacturer), seo: {}, status: "DRAFT" },
          ],
        },
      },
    });
  }
}

/** Adds catalogue entries to the seeded menus and pages once (skipped if an admin already added them). */
export async function seedCatalogueNavigation() {
  const header = await prisma.menu.findUnique({ where: { key: "header" }, include: { items: true } });
  if (header && !header.items.some((i) => i.routeKey === "products")) {
    await prisma.menuItem.updateMany({ where: { menuId: header.id, parentId: null, sortOrder: { gte: 1 } }, data: { sortOrder: { increment: 1 } } });
    const group = await prisma.menuItem.create({
      data: { menuId: header.id, linkType: "NONE", sortOrder: 1, translations: { create: [{ locale: "nl", label: "Producten" }, { locale: "en", label: "Products" }] } },
    });
    await prisma.menuItem.create({
      data: { menuId: header.id, parentId: group.id, linkType: "ROUTE", routeKey: "products", sortOrder: 0, translations: { create: [{ locale: "nl", label: "Alle producten" }, { locale: "en", label: "All products" }] } },
    });
    for (const [j, key] of (["stationary", "portable", "filling", "cylinders"] as const).entries()) {
      const c = CATEGORIES.find((x) => x.key === key)!;
      const t = await prisma.categoryTranslation.findUniqueOrThrow({ where: { locale_slug: { locale: "nl", slug: c.nl[1] } } });
      await prisma.menuItem.create({
        data: { menuId: header.id, parentId: group.id, linkType: "CATEGORY", categoryId: t.categoryId, sortOrder: j + 1, translations: { create: [{ locale: "nl", label: c.nl[0] }, { locale: "en", label: c.en[0] }] } },
      });
    }
  }
  const resources = await prisma.menu.findUnique({ where: { key: "footer_resources" }, include: { items: true } });
  if (resources && !resources.items.some((i) => i.routeKey === "manuals")) {
    await prisma.menuItem.create({
      data: { menuId: resources.id, linkType: "ROUTE", routeKey: "manuals", sortOrder: 0, translations: { create: [{ locale: "nl", label: "Handleidingen" }, { locale: "en", label: "Product manuals" }] } },
    });
  }

  // Homepage: featured products after the services; maintenance page: supported equipment list.
  const addSection = async (systemOrSlug: { systemKey?: string; nlSlug?: string }, type: string, after: string, data: Record<"nl" | "en", object>) => {
    const page = systemOrSlug.systemKey
      ? await prisma.page.findUnique({ where: { systemKey: systemOrSlug.systemKey }, include: { translations: { include: { sections: true } } } })
      : (await prisma.pageTranslation.findUnique({ where: { locale_slug: { locale: "nl", slug: systemOrSlug.nlSlug! } }, include: { page: { include: { translations: { include: { sections: true } } } } } }))?.page;
    if (!page) return;
    for (const t of page.translations) {
      if (t.sections.some((s) => s.type === type) || !(t.locale in data)) continue;
      const anchor = t.sections.find((s) => s.type === after);
      const position = anchor ? anchor.sortOrder + 1 : t.sections.length;
      await prisma.$transaction(async (tx) => {
        await tx.pageSection.updateMany({ where: { pageTranslationId: t.id, sortOrder: { gte: position } }, data: { sortOrder: { increment: 1 } } });
        await tx.pageSection.create({ data: { pageTranslationId: t.id, type, sortOrder: position, data: data[t.locale as "nl" | "en"] } });
        await snapshotVersion(tx, t.id, null);
      });
    }
  };
  await addSection({ systemKey: "home" }, "featuredProducts", "serviceCards", {
    nl: { title: "Uitgelichte apparatuur", intro: "Een selectie uit ons aanbod zuurstofapparatuur.", productIds: [], limit: 6, showAllLink: true },
    en: { title: "Featured equipment", intro: "A selection of our oxygen equipment.", productIds: [], limit: 6, showAllLink: true },
  });
  await addSection({ nlSlug: "diensten/onderhoud-en-reparatie" }, "supportedEquipment", "richText", {
    nl: { title: "Apparatuur die wij onderhouden en repareren", intro: "Wij onderhouden en repareren onder meer de volgende apparaten. Staat uw apparaat er niet bij? Neem contact met ons op." },
    en: { title: "Equipment we maintain and repair", intro: "We maintain and repair the following devices, among others. Is your device not listed? Please contact us." },
  });
}

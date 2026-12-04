// Idempotent seed: safe to run repeatedly. Existing content edited in the admin is NOT overwritten
// (pages, menus and settings are only created when missing). Roles/permissions are synced.
import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { ALL_PERMISSIONS, DEFAULT_BRAND, ROLE_SEEDS, SEED_LANGUAGES, permissionsForRole, parseBlock } from "@fermeditech/shared";
import { prisma } from "../../src/core/db.js";
import { sanitizeRichText } from "../../src/core/sanitize.js";
import { snapshotVersion } from "../../src/modules/pages/service.js";
import { UI_STRINGS } from "./strings.js";
import { MENUS, PAGES } from "./pages.js";
import { seedCatalogue, seedCatalogueNavigation } from "./catalogue.js";
import { seedLocationAndSections, seedPartners } from "./partners.js";
import { seedBlogNavigation, seedPrivacyForm, seedHolidayForm, seedServiceForms, seedServiceSystemKeys, seedTrainingCatalogue } from "./services.js";
import { seedDestinations } from "./holiday.js";

async function seedLanguages() {
  for (const l of SEED_LANGUAGES) {
    await prisma.language.upsert({ where: { code: l.code }, create: { ...l, isEnabled: true }, update: {} });
  }
}

async function seedAccess() {
  for (const key of ALL_PERMISSIONS) {
    const [module, action] = key.split(".") as [string, string];
    await prisma.permission.upsert({ where: { key }, create: { key, module, action }, update: {} });
  }
  const perms = new Map((await prisma.permission.findMany()).map((p) => [p.key, p.id]));
  for (const r of ROLE_SEEDS) {
    const role = await prisma.role.upsert({
      where: { key: r.key },
      create: { key: r.key, name: r.name, description: r.description, isSystem: true, requiresMfa: r.requiresMfa },
      update: {},
    });
    // Seed defaults only for roles that have no permissions yet (admins may have customised the rest).
    const count = await prisma.rolePermission.count({ where: { roleId: role.id } });
    if (count === 0 || r.key === "super_admin") {
      await prisma.rolePermission.createMany({
        data: permissionsForRole(r).map((k) => ({ roleId: role.id, permissionId: perms.get(k)! })),
        skipDuplicates: true,
      });
    }
  }
}

async function seedAdmin() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@fermeditech.local").toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) return;
  const password = randomBytes(12).toString("base64url") + "7a";
  const role = await prisma.role.findUniqueOrThrow({ where: { key: "super_admin" } });
  await prisma.user.create({
    data: {
      email, type: "STAFF", firstName: "Super", lastName: "Admin", emailVerifiedAt: new Date(),
      passwordHash: await argon2.hash(password), roles: { create: { roleId: role.id } },
    },
  });
  if (process.env.SEED_NO_CREDENTIALS_FILE) return; // test runs set their own credentials
  if (process.env.NODE_ENV === "production") {
    // Containers have no persistent place for a file: show the password once. Sign-in requires setting up MFA.
    console.log(`\nCreated super admin ${email}\nOne-time password: ${password}\nSign in, set up two-factor authentication and change this password straight away.\n`);
    return;
  }
  const file = new URL("../../.admin-credentials", import.meta.url);
  writeFileSync(file, `Admin login (delete this file after first sign-in)\nemail: ${email}\npassword: ${password}\n`, { mode: 0o600 });
  console.log(`Created super admin ${email}; credentials written to apps/api/.admin-credentials`);
}

async function seedSettings() {
  const values: Record<string, unknown> = {
    "general.company": {
      name: "Fermeditech", legalName: "Fermeditech B.V.", kvkNumber: "", vatNumber: "",
      websiteUrl: "https://www.fermeditech.nl", timezone: "Europe/Amsterdam", currency: "EUR", logoUrl: "", faviconUrl: "",
    },
    "general.address": { street: "Antennestraat 72", postalCode: "1322 AS", city: "Almere", country: "NL" },
    "business.contact": {
      customerServicePhone: "036 230 28 66", customerServiceEmail: "info@fermeditech.nl",
      emergencyPhone: "036 230 28 98", holidayPhone: "036 230 28 98", holidayEmail: "ots@fermeditech.nl", privacyEmail: "info@fermeditech.nl",
    },
    "branding.colors": DEFAULT_BRAND,
    features: {
      comingSoon: false, customerRegistration: false, deviceRegistration: false, rentalInquiries: false, holidayDelivery: false,
      trainingBookings: false, blog: false, onlinePayments: false, aiAssistance: false, newsletter: false, analytics: false,
    },
    social: { facebook: "", twitter: "", youtube: "", linkedin: "", instagram: "" },
    "business.quotations": {
      validityDays: 30,
      vatRates: [{ label: "21 %", bp: 2100 }, { label: "9 %", bp: 900 }, { label: "0 % / vrijgesteld", bp: 0 }],
      defaultVatBp: 2100,
      termsNl: "Op deze offerte zijn onze algemene voorwaarden van toepassing. Prijzen zijn in euro's.",
      termsEn: "Our general terms and conditions apply to this quotation. Prices are in euros.",
    },
  };
  for (const [key, value] of Object.entries(values)) {
    await prisma.setting.upsert({ where: { key }, create: { key, group: key.split(".")[0]!, value: value as object, isPublic: true }, update: {} });
  }
  await prisma.setting.upsert({ where: { key: "general.texts" }, create: { key: "general.texts", group: "general", isPublic: true }, update: {} });
  const texts = {
    nl: {
      tagline: "Medische technologie en zuurstofapparatuur",
      description: "Fermeditech verzorgt onderhoud, reparatie, verkoop en verhuur van zuurstofapparatuur, met een 24/7 storingsdienst en vakantielevering.",
      openingHours: "Ma–vr 09.00–17.00 · za–zo op afspraak",
      footerNote: "",
      comingSoonTitle: "Binnenkort online",
      comingSoonText: "Onze nieuwe website is in ontwikkeling. Voor storingen zijn wij 24/7 bereikbaar.",
      emergencyMedicalNotice: "Bij direct medisch gevaar: bel 112.",
    },
    en: {
      tagline: "Medical technology and oxygen equipment",
      description: "Fermeditech provides maintenance, repair, sales and rental of oxygen equipment, with a 24/7 breakdown service and holiday delivery.",
      openingHours: "Mon–Fri 09:00–17:00 · Sat–Sun by appointment",
      footerNote: "",
      comingSoonTitle: "Coming soon",
      comingSoonText: "Our new website is under construction. Our breakdown service is available 24/7.",
      emergencyMedicalNotice: "In immediate medical danger: call 112.",
    },
  };
  for (const [locale, value] of Object.entries(texts)) {
    await prisma.settingTranslation.upsert({
      where: { settingKey_locale: { settingKey: "general.texts", locale } },
      create: { settingKey: "general.texts", locale, value },
      update: {},
    });
  }
}

async function seedStrings() {
  for (const [id, values] of Object.entries(UI_STRINGS)) {
    const [namespace, ...rest] = id.split(".");
    const key = rest.join(".");
    for (const [locale, value] of Object.entries(values)) {
      await prisma.translationString.upsert({
        where: { namespace_key_locale: { namespace: namespace!, key, locale } },
        create: { namespace: namespace!, key, locale, value },
        update: {},
      });
    }
  }
}

async function seedPages() {
  const ids: Record<string, string> = {};
  for (const p of PAGES) {
    const nlSlug = p.nl.slug;
    const existing = await prisma.pageTranslation.findUnique({ where: { locale_slug: { locale: "nl", slug: nlSlug } } });
    if (existing) {
      ids[p.key] = existing.pageId;
      continue;
    }
    const page = await prisma.page.create({ data: { systemKey: p.systemKey ?? null, template: p.template, sortOrder: p.sortOrder } });
    ids[p.key] = page.id;
    for (const locale of ["nl", "en"] as const) {
      const t = p[locale];
      const sections = t.sections.map((s, i) => {
        const parsed = parseBlock(s.type, s.data);
        if (!parsed.success) throw new Error(`Seed page ${p.key}/${locale} section ${i}: ${parsed.error}`);
        const data = parsed.data as Record<string, unknown>;
        if (s.type === "richText") data.html = sanitizeRichText(String(data.html));
        return { type: s.type, sortOrder: i, data: data as object };
      });
      await prisma.$transaction(async (tx) => {
        const tr = await tx.pageTranslation.create({
          data: {
            pageId: page.id, locale, title: t.title, slug: t.slug, summary: t.summary || null,
            seo: { canonical: "", ogTitle: "", ogDescription: "", ogImage: "", robots: "index,follow", ...t.seo },
            status: t.status, publishAt: t.status === "PUBLISHED" ? new Date() : null,
            sections: { create: sections },
          },
        });
        await snapshotVersion(tx, tr.id, null);
      });
    }
  }
  return ids;
}

async function seedMenus(pageIds: Record<string, string>) {
  for (const m of MENUS) {
    const existing = await prisma.menu.findUnique({ where: { key: m.key } });
    if (existing) continue;
    const menu = await prisma.menu.create({ data: { key: m.key, name: m.name } });
    const titles = async (pageKey: string) => {
      const ts = await prisma.pageTranslation.findMany({ where: { pageId: pageIds[pageKey]! } });
      return ts.map((t) => ({ locale: t.locale, label: t.title }));
    };
    for (const [i, item] of m.items.entries()) {
      if (item.page) {
        await prisma.menuItem.create({
          data: { menuId: menu.id, linkType: "PAGE", pageId: pageIds[item.page]!, sortOrder: i, translations: { create: await titles(item.page) } },
        });
      } else if (item.group) {
        const group = await prisma.menuItem.create({
          data: {
            menuId: menu.id, linkType: "NONE", sortOrder: i,
            translations: { create: [{ locale: "nl", label: item.group.nl }, { locale: "en", label: item.group.en }] },
          },
        });
        for (const [j, child] of (item.children ?? []).entries()) {
          await prisma.menuItem.create({
            data: { menuId: menu.id, parentId: group.id, linkType: "PAGE", pageId: pageIds[child]!, sortOrder: j, translations: { create: await titles(child) } },
          });
        }
      }
    }
  }
}

await seedLanguages();
await seedAccess();
await seedAdmin();
await seedSettings();
await seedStrings();
await seedMenus(await seedPages());
await seedCatalogue();
await seedCatalogueNavigation();
await seedLocationAndSections();
await seedServiceForms();
await seedDestinations();
await seedHolidayForm();
await seedTrainingCatalogue();
await seedServiceSystemKeys();
await seedBlogNavigation();
await seedPrivacyForm();
// Partner logos are downloaded from fermeditech.nl; skipped in test runs (no network dependency).
await seedPartners({ download: !process.env.SEED_NO_CREDENTIALS_FILE });
console.log("Seed complete.");
await prisma.$disconnect();

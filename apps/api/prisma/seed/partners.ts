// Partner logos (our manufacturers, D50), map location and contact-page sections (client request 2026-11-30).
// Logos come from fermeditech.nl (same authorised reuse as D5). The "GECERTIFICEERD" line under
// two logos is cropped off: certification claims are not published until certificates are supplied (Q3).
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { slugify } from "@fermeditech/shared";
import { prisma } from "../../src/core/db.js";
import { storeFile } from "../../src/modules/media/routes.js";
import { addSection, REFERENCE_BASE } from "./catalogue.js";

/** Logos from the old site, per manufacturer (the manufacturer is created when it does not exist yet). */
const PARTNERS: { name: string; file: string; cropTop?: number }[] = [
  { name: "Invacare", file: "logo-invacare.jpg" },
  { name: "Inogen", file: "logo-inogen.jpg" },
  { name: "DeVilbiss", file: "logo-devilbiss.jpg" },
  { name: "GCE Healthcare", file: "logo-gce.jpg" },
  { name: "Caire", file: "care-img.jpg", cropTop: 170 },
  { name: "PARI", file: "pari-img.jpg", cropTop: 170 },
];

async function download(file: string) {
  for (const base of [REFERENCE_BASE.replace("http://", "https://"), REFERENCE_BASE]) {
    try {
      const res = await fetch(base + file, { signal: AbortSignal.timeout(30_000), headers: { "User-Agent": "FermeditechMigration/1.0" } });
      if (res.ok) return { buf: Buffer.from(await res.arrayBuffer()), url: base + file };
    } catch {
      /* try next */
    }
  }
  return null;
}

export async function seedManufacturerLogos(options: { download: boolean }) {
  for (const p of PARTNERS) {
    const existing = await prisma.manufacturer.findFirst({ where: { name: { equals: p.name } /* case-insensitive by the database collation */ } });
    if (existing?.logoId || !options.download) continue; // an edited logo is never replaced
    const d = await download(p.file);
    if (!d) {
      console.log(`Manufacturer logo not downloadable: ${p.file}`);
      continue;
    }
    let buf = d.buf;
    if (p.cropTop) {
      const meta = await sharp(buf).metadata();
      const cropped = await sharp(buf).extract({ left: 0, top: 0, width: meta.width!, height: Math.min(p.cropTop, meta.height!) }).png().toBuffer();
      buf = await sharp(cropped).trim({ threshold: 20 }).extend({ top: 12, bottom: 12, left: 12, right: 12, background: "#ffffff" }).png().toBuffer();
    }
    const media = await storeFile(buf, `logo-${p.name.toLowerCase().replace(/\W+/g, "-")}.${p.cropTop ? "png" : "jpg"}`, "PUBLIC", null, { sourceUrl: d.url, altText: { nl: p.name, en: p.name } });
    const logo = { logoId: media.id, showLogo: true };
    if (existing) await prisma.manufacturer.update({ where: { id: existing.id }, data: logo });
    else await prisma.manufacturer.create({ data: { name: p.name, slug: slugify(p.name), ...logo } });
  }
  await seedBundledLogos();
}

/**
 * Logos of the other manufacturers, bundled in prisma/seed/logos (greyscale like the old-site logos).
 * Sources: airsep.com, kroeber.de (white logo recoloured dark grey), nidekmedical.com and Wikimedia Commons
 * (Philips wordmark). Drive DeVilbiss shares the DeVilbiss logo and is not shown twice in the strip.
 * AngelBiss and SeQual have no logo yet: no official source was found (SeQual is a CAIRE brand).
 */
const BUNDLED: { name: string; file: string }[] = [
  { name: "AirSep", file: "airsep.png" },
  { name: "Kröber", file: "kroeber.png" },
  { name: "Nidek Medical", file: "nidek-medical.png" },
  { name: "Philips Respironics", file: "philips-respironics.png" },
];

async function seedBundledLogos() {
  for (const b of BUNDLED) {
    const m = await prisma.manufacturer.findUnique({ where: { name: b.name } });
    if (!m || m.logoId) continue; // an edited logo is never replaced
    const buf = readFileSync(new URL(`./logos/${b.file}`, import.meta.url));
    const media = await storeFile(buf, `logo-${m.slug}.png`, "PUBLIC", null, { altText: { nl: b.name, en: b.name } });
    await prisma.manufacturer.update({ where: { id: m.id }, data: { logoId: media.id, showLogo: true } });
  }
  const devilbiss = await prisma.manufacturer.findUnique({ where: { name: "DeVilbiss" } });
  const drive = await prisma.manufacturer.findUnique({ where: { name: "Drive DeVilbiss" } });
  if (devilbiss?.logoId && drive && !drive.logoId) await prisma.manufacturer.update({ where: { id: drive.id }, data: { logoId: devilbiss.logoId } });
}

export async function seedLocationAndSections() {
  // The privacy page is linked from forms: give it a stable system key (the link appears once it is published).
  const privacy = await prisma.pageTranslation.findUnique({ where: { locale_slug: { locale: "nl", slug: "privacybeleid" } }, include: { page: true } });
  if (privacy && !privacy.page.systemKey && !(await prisma.page.findUnique({ where: { systemKey: "privacy" } }))) {
    await prisma.page.update({ where: { id: privacy.pageId }, data: { systemKey: "privacy" } });
  }

  const contact = { nlSlug: "contact" };
  await addSection(contact, "contactForm", "richText", {
    nl: { title: "Stuur ons een bericht", intro: "", inquiryType: "CONTACT" },
    en: { title: "Send us a message", intro: "", inquiryType: "CONTACT" },
  });
  // No map section: the address card at the top has the directions button.
  await addSection(contact, "partners", "contactForm", {
    nl: { title: "Merken waarmee wij werken", intro: "", style: "grid" },
    en: { title: "Brands we work with", intro: "", style: "grid" },
  });

  const home = { systemKey: "home" };
  await addSection(home, "partners", "trust", {
    nl: { title: "Merken waarmee wij werken", intro: "Wij leveren, onderhouden en repareren apparatuur van toonaangevende fabrikanten.", style: "marquee" },
    en: { title: "Brands we work with", intro: "We supply, maintain and repair equipment from leading manufacturers.", style: "marquee" },
  });
  await addSection(home, "map", "partners", {
    nl: { title: "Bezoek ons in Almere", intro: "", showAddress: true },
    en: { title: "Visit us in Almere", intro: "", showAddress: true },
  });
}

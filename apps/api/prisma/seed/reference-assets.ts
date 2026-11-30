// Imports product photos and manuals from fermeditech.nl (client-authorised reuse, decision D5).
// Downloads are treated as untrusted: every file goes through content sniffing and images are
// re-encoded by storeFile(). Provenance is kept in media.source_url. Safe to run repeatedly.
import { slugify } from "@fermeditech/shared";
import { prisma } from "../../src/core/db.js";
import { storeFile } from "../../src/modules/media/routes.js";
import { PRODUCTS, REFERENCE_BASE } from "./catalogue.js";

const report = { images: 0, manuals: 0, skipped: 0, failed: [] as string[] };
const MAX_BYTES = 50 * 1024 * 1024; // PDFs up to 50 MB; images are limited to 15 MB by storeFile()

async function download(file: string): Promise<{ buf: Buffer; url: string } | null> {
  for (const base of [REFERENCE_BASE.replace("http://", "https://"), REFERENCE_BASE]) {
    const url = base + encodeURIComponent(file).replace(/%2F/g, "/");
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(120_000), headers: { "User-Agent": "FermeditechMigration/1.0" } });
      if (!res.ok) continue;
      const len = Number(res.headers.get("content-length") ?? 0);
      if (len > MAX_BYTES) throw new Error(`${file} is larger than 50 MB`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_BYTES) throw new Error(`${file} is larger than 50 MB`);
      return { buf, url };
    } catch (e) {
      if (String(e).includes("larger than")) {
        report.failed.push((e as Error).message);
        return null;
      }
    }
  }
  return null;
}

for (const p of PRODUCTS) {
  const t = await prisma.productTranslation.findUnique({ where: { locale_slug: { locale: "nl", slug: slugify(p.name) } }, include: { product: { include: { images: true, documents: true } } } });
  if (!t) continue;
  const product = t.product;

  if (p.image && product.images.length === 0) {
    const source = REFERENCE_BASE + p.image;
    let media = await prisma.media.findFirst({ where: { sourceUrl: { in: [source, source.replace("http://", "https://")] }, deletedAt: null } });
    if (!media) {
      const d = await download(p.image);
      if (!d) report.failed.push(`${p.image}: not downloadable`);
      else {
        try {
          media = await storeFile(d.buf, p.image, "PUBLIC", null, { sourceUrl: d.url, altText: { nl: p.name, en: p.name } });
          report.images++;
        } catch (e) {
          report.failed.push(`${p.image}: ${(e as Error).message}`);
        }
      }
    }
    if (media) await prisma.productImage.create({ data: { productId: product.id, mediaId: media.id, isPrimary: true } });
  } else if (p.image) report.skipped++;

  if (p.manual && product.documents.length === 0) {
    const source = REFERENCE_BASE + p.manual;
    let media = await prisma.media.findFirst({ where: { sourceUrl: { in: [source, source.replace("http://", "https://")] }, deletedAt: null } });
    if (!media) {
      const d = await download(p.manual);
      if (!d) report.failed.push(`${p.manual}: not downloadable`);
      else {
        try {
          media = await storeFile(d.buf, p.manual, "PUBLIC", null, { sourceUrl: d.url });
          report.manuals++;
        } catch (e) {
          report.failed.push(`${p.manual}: ${(e as Error).message}`);
        }
      }
    }
    if (media) {
      const doc = await prisma.document.create({
        data: {
          type: "MANUAL", visibility: "PUBLIC", locale: p.manualLocale ?? null, status: "PUBLISHED",
          title: { nl: `Gebruiksaanwijzing ${p.name}`, en: `User manual ${p.name}` },
          versions: { create: { version: 1, mediaId: media.id, isCurrent: true, notes: `Imported from ${media.sourceUrl}` } },
        },
      });
      await prisma.productDocument.create({ data: { productId: product.id, documentId: doc.id } });
    }
  } else if (p.manual) report.skipped++;
}

console.log(`Imported ${report.images} images and ${report.manuals} manuals; ${report.skipped} already present.`);
if (report.failed.length) console.log(`Failed (${report.failed.length}):\n  ${report.failed.join("\n  ")}`);
await prisma.$disconnect();

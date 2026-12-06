import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { randomToken } from "../../core/crypto.js";
import { deleteObject, publicUrl, putObject, signedUrl, variantUrls } from "../../core/storage.js";
import { scanBuffer } from "../../core/scan.js";
import { AppError } from "../../core/errors.js";

export const adminMediaRouter = Router();

const MAX_BYTES = 50 * 1024 * 1024; // PDFs
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } });

const IMAGE_TYPES: Record<string, string> = { jpeg: "jpg", png: "png", webp: "webp", avif: "avif", gif: "gif" };
const WIDTHS = [480, 960, 1600];
/** Widths to generate: the standard sizes below the original (never upscaled); small images get one at their own width. */
export function variantWidths(width: number | null | undefined) {
  const ws = WIDTHS.filter((w) => !width || w < width);
  return ws.length ? ws : width ? [width] : [];
}

/** Identifies the file by its content (magic bytes), never by the client-supplied type or name. */
async function sniff(buf: Buffer): Promise<{ kind: "image" | "pdf"; ext: string; mime: string; width?: number; height?: number } | null> {
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return { kind: "pdf", ext: "pdf", mime: "application/pdf" };
  try {
    const meta = await sharp(buf).metadata();
    const ext = meta.format ? IMAGE_TYPES[meta.format] : undefined;
    if (!ext) return null;
    return { kind: "image", ext, mime: `image/${meta.format}`, width: meta.width, height: meta.height };
  } catch {
    return null;
  }
}

export async function storeFile(buf: Buffer, originalName: string, visibility: "PUBLIC" | "PRIVATE", uploadedBy: string | null, extra: { sourceUrl?: string; altText?: Record<string, string> } = {}) {
  const info = await sniff(buf);
  if (!info) throw badRequest("Only JPEG, PNG, WebP, AVIF, GIF images and PDF documents are allowed");
  if (info.kind === "image" && buf.length > MAX_IMAGE_BYTES) throw badRequest("Images can be at most 15 MB");
  // Scan the file as uploaded, before anything is stored or decoded further.
  const scan = await scanBuffer(buf);
  if (scan.status === "INFECTED") {
    console.warn(`[scan] Refused upload "${originalName.slice(0, 100)}": ${scan.signature}`);
    throw new AppError(422, "FILE_INFECTED", "This file contains malware and was not uploaded.");
  }
  const base = randomToken(18);
  let stored = buf;
  const variants: Record<string, string> = {};
  if (info.kind === "image") {
    // Re-encode: strips EXIF/GPS metadata and any trailing payload.
    stored = await sharp(buf).rotate().toBuffer();
    if (info.ext !== "gif") {
      // Variants store storage keys; addresses are worked out when shown (local /media or the CDN).
      // WebP for every browser, plus smaller AVIF files for browsers that support it.
      for (const w of variantWidths(info.width)) {
        const resized = sharp(buf).rotate().resize({ width: w });
        const webp = `${base}-${w}.webp`;
        await putObject(visibility, webp, await resized.clone().webp({ quality: 78 }).toBuffer());
        variants[String(w)] = webp;
        const avif = `${base}-${w}.avif`;
        await putObject(visibility, avif, await resized.clone().avif({ quality: 55, effort: 4 }).toBuffer());
        variants[`avif-${w}`] = avif;
      }
    }
  }
  const storageKey = `${base}.${info.ext}`;
  await putObject(visibility, storageKey, stored);
  return prisma.media.create({
    data: {
      visibility,
      storageKey,
      originalName: originalName.slice(0, 200),
      mimeType: info.mime,
      sizeBytes: stored.length,
      width: info.width ?? null,
      height: info.height ?? null,
      variants,
      checksum: createHash("sha256").update(buf).digest("hex"),
      scanStatus: scan.status,
      altText: extra.altText ?? {},
      sourceUrl: extra.sourceUrl ?? null,
      uploadedBy,
    },
  });
}

const present = (m: { id: string; storageKey: string; visibility: string; variants: unknown } & Record<string, unknown>) => ({
  ...m,
  url: m.visibility === "PUBLIC" ? publicUrl(m.storageKey) : signedUrl(m.storageKey),
  variants: variantUrls(m.visibility, m.variants),
});

adminMediaRouter.get(
  "/",
  requirePermission("media.view"),
  ah(async (req, res) => {
    const { page, pageSize, q } = parseQuery(pagination, req);
    const type = req.query.type === "image" ? "image/" : req.query.type === "pdf" ? "application/pdf" : undefined;
    const where = {
      deletedAt: null,
      ...(q ? { originalName: { contains: q } } : {}),
      ...(type ? { mimeType: { startsWith: type } } : {}),
    };
    const [total, items] = await Promise.all([
      prisma.media.count({ where }),
      prisma.media.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    res.json(paged(items.map(present), total, page, pageSize));
  }),
);

adminMediaRouter.post(
  "/",
  requirePermission("media.create"),
  upload.single("file"),
  ah(async (req, res) => {
    if (!req.file) throw badRequest("Choose a file to upload");
    const visibility = req.body.visibility === "PRIVATE" ? "PRIVATE" : "PUBLIC";
    const media = await storeFile(req.file.buffer, req.file.originalname, visibility, req.auth!.user.id);
    await audit(req, "media.upload", "media", media.id, { name: media.originalName, visibility });
    res.status(201).json(present(media));
  }),
);

adminMediaRouter.put(
  "/:id",
  requirePermission("media.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { altText } = parseBody(z.object({ altText: z.record(z.string(), z.string().trim().max(200)) }), req);
    const media = await prisma.media.update({ where: { id }, data: { altText } }).catch(() => {
      throw notFound("File");
    });
    await audit(req, "media.update", "media", id, { altText });
    res.json(present(media));
  }),
);

/** Where is this file used? Checks page sections, settings and document versions. */
async function usage(storageKey: string, id: string) {
  const needle = `%${storageKey.split(".")[0]}%`;
  const [sections, settings, docs, productImages, manufacturerLogos] = await Promise.all([
    prisma.$queryRaw<{ count: bigint }[]>`SELECT count(*) AS count FROM page_sections WHERE CAST(data AS CHAR) LIKE ${needle}`,
    prisma.$queryRaw<{ count: bigint }[]>`SELECT count(*) AS count FROM settings WHERE CAST(value AS CHAR) LIKE ${needle}`,
    prisma.documentVersion.count({ where: { mediaId: id } }),
    prisma.productImage.count({ where: { mediaId: id } }),
    prisma.manufacturer.count({ where: { logoId: id } }),
  ]);
  return Number(sections[0]?.count ?? 0) + Number(settings[0]?.count ?? 0) + docs + productImages + manufacturerLogos;
}

adminMediaRouter.delete(
  "/:id",
  requirePermission("media.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const media = await prisma.media.findFirst({ where: { id, deletedAt: null } });
    if (!media) throw notFound("File");
    const used = await usage(media.storageKey, id);
    if (used > 0) throw conflict(`This file is used in ${used} place(s). Remove it there first.`);
    await prisma.media.update({ where: { id }, data: { deletedAt: new Date() } });
    await deleteObject(media.visibility, media.storageKey);
    for (const v of Object.values((media.variants ?? {}) as Record<string, string>)) {
      await deleteObject(media.visibility, v.replace(/^\/media\//, "").replace(/^https?:\/\/[^/]+\//, ""));
    }
    await audit(req, "media.delete", "media", id, { name: media.originalName });
    res.status(204).end();
  }),
);

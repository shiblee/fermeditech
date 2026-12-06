// Product manuals (Admin → Product manuals) with versioning (spec §21): manuals, datasheets, brochures; certificates
// are stored here too but managed in Admin → Certificates.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { currentFile, DOC_TYPES } from "./service.js";

export const adminDocumentsRouter = Router();

const docInput = z.object({
  type: z.enum(DOC_TYPES),
  visibility: z.enum(["PUBLIC", "PRIVATE"]),
  locale: z.string().max(10).nullable().default(null),
  title: z.record(z.string(), z.string().trim().max(200)).refine((t) => Object.values(t).some(Boolean), "Enter a title"),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
  expiresAt: z.iso.datetime().nullable().default(null),
});

async function assertPdfMedia(mediaId: string, visibility: string) {
  const m = await prisma.media.findFirst({ where: { id: mediaId, deletedAt: null } });
  if (!m) throw badRequest("Upload the file to the media library first");
  if (m.mimeType !== "application/pdf" && !m.mimeType.startsWith("image/")) throw badRequest("Documents must be PDF or image files");
  if (m.visibility !== visibility) throw badRequest(`The file is ${m.visibility.toLowerCase()} but the document is ${visibility.toLowerCase()}`);
}

adminDocumentsRouter.get(
  "/",
  requirePermission("documents.view"),
  ah(async (req, res) => {
    const { page, pageSize, q } = parseQuery(pagination.extend({ type: z.enum(DOC_TYPES).optional(), excludeType: z.enum(DOC_TYPES).optional() }), req);
    const type = typeof req.query.type === "string" ? (req.query.type as (typeof DOC_TYPES)[number]) : undefined;
    // Certificates have their own admin section; Product manuals leaves them out with excludeType=CERTIFICATE.
    const excludeType = typeof req.query.excludeType === "string" ? (req.query.excludeType as (typeof DOC_TYPES)[number]) : undefined;
    const where = {
      ...(type ? { type } : excludeType ? { type: { not: excludeType } } : {}),
      ...(q ? { OR: [{ title: { path: "$.nl", string_contains: q } }, { title: { path: "$.en", string_contains: q } }] } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.document.count({ where }),
      prisma.document.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { versions: { include: { media: true }, orderBy: { version: "desc" } }, products: { include: { product: { include: { translations: { where: { locale: "nl" } } } } } } },
      }),
    ]);
    res.json(paged(rows.map((d) => ({
      id: d.id, type: d.type, visibility: d.visibility, locale: d.locale, title: d.title, status: d.status, expiresAt: d.expiresAt,
      file: currentFile(d),
      versions: d.versions.map((v) => ({ version: v.version, isCurrent: v.isCurrent, createdAt: v.createdAt, notes: v.notes, originalName: v.media.originalName })),
      products: d.products.map((p) => p.product.translations[0]?.name ?? ""),
    })), total, page, pageSize));
  }),
);

adminDocumentsRouter.post(
  "/",
  requirePermission("documents.create"),
  ah(async (req, res) => {
    const body = parseBody(docInput.extend({ mediaId: z.uuid() }), req);
    await assertPdfMedia(body.mediaId, body.visibility);
    const d = await prisma.document.create({
      data: {
        type: body.type, visibility: body.visibility, locale: body.locale, title: body.title, status: body.status,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        versions: { create: { version: 1, mediaId: body.mediaId, isCurrent: true, createdBy: req.auth!.user.id } },
      },
    });
    await audit(req, "document.create", "document", d.id, body);
    res.status(201).json({ id: d.id });
  }),
);

adminDocumentsRouter.put(
  "/:id",
  requirePermission("documents.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const body = parseBody(docInput, req);
    const d = await prisma.document.findUnique({ where: { id }, include: { versions: { include: { media: true } } } });
    if (!d) throw notFound("Document");
    if (d.versions.some((v) => v.media.visibility !== body.visibility)) throw conflict("Visibility must match the stored files. Upload a new version with the right visibility instead.");
    await prisma.document.update({ where: { id }, data: { ...body, expiresAt: body.expiresAt ? new Date(body.expiresAt) : null } });
    await audit(req, "document.update", "document", id, body);
    res.json({ ok: true });
  }),
);

/** New version: the previous file stays in history; only the newest is served. */
adminDocumentsRouter.post(
  "/:id/versions",
  requirePermission("documents.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { mediaId, notes } = parseBody(z.object({ mediaId: z.uuid(), notes: z.string().trim().max(300).default("") }), req);
    const d = await prisma.document.findUnique({ where: { id }, include: { versions: true } });
    if (!d) throw notFound("Document");
    await assertPdfMedia(mediaId, d.visibility);
    const version = Math.max(0, ...d.versions.map((v) => v.version)) + 1;
    await prisma.$transaction([
      prisma.documentVersion.updateMany({ where: { documentId: id }, data: { isCurrent: false } }),
      prisma.documentVersion.create({ data: { documentId: id, version, mediaId, isCurrent: true, notes: notes || null, createdBy: req.auth!.user.id } }),
    ]);
    await audit(req, "document.new_version", "document", id, { version, mediaId });
    res.status(201).json({ version });
  }),
);

adminDocumentsRouter.delete(
  "/:id",
  requirePermission("documents.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const n = await prisma.productDocument.count({ where: { documentId: id } });
    if (n) throw conflict(`This document is attached to ${n} product(s). Detach it first, or archive it.`);
    await prisma.$transaction([prisma.documentVersion.deleteMany({ where: { documentId: id } }), prisma.document.delete({ where: { id } })]);
    await audit(req, "document.delete", "document", id);
    res.status(204).end();
  }),
);

import { applyTranslationContent, type TranslationInput } from "./service.js";
import { AI_MODEL, aiAvailable, assertAiAvailable, translateContent } from "../ai/translate.js";
import { Prisma } from "../../generated/prisma/client.js";
import { Router } from "express";
import { z } from "zod";
import { canTransition, slugify, transitionPermission, type PermissionKey } from "@fermeditech/shared";
import { freeSlug } from "../../core/slug.js";
import { prisma } from "../../core/db.js";
import { ah, AppError, badRequest, conflict, forbidden, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { assertCan, can, requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { enabledLocales } from "../languages/service.js";
import {
  completeness, isLive, localePath, prepareSections, REVIEWED_TEMPLATES, snapshotVersion, TEMPLATES, translationInput,
} from "./service.js";

export const adminPagesRouter = Router();

const localeParam = async (value: unknown) => {
  if (typeof value !== "string" || !(await enabledLocales(true)).includes(value)) throw badRequest("Unknown language");
  return value;
};

adminPagesRouter.get(
  "/",
  requirePermission("pages.view"),
  ah(async (req, res) => {
    const { page, pageSize, q } = parseQuery(
      pagination.extend({ status: z.string().optional(), template: z.enum(TEMPLATES).optional() }),
      req,
    );
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const template = typeof req.query.template === "string" ? req.query.template : undefined;
    const where = {
      deletedAt: null,
      ...(template ? { template } : {}),
      ...(q || status
        ? {
            translations: {
              some: {
                ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" as const } }, { slug: { contains: q } }] } : {}),
                ...(status ? { status: status as never } : {}),
              },
            },
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.page.count({ where }),
      prisma.page.findMany({
        where,
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { translations: { include: { _count: { select: { sections: true } } } } },
      }),
    ]);
    const locales = await enabledLocales();
    const items = rows.map((p) => ({
      id: p.id,
      systemKey: p.systemKey,
      template: p.template,
      updatedAt: p.updatedAt,
      translations: Object.fromEntries(
        locales.map((l) => {
          const t = p.translations.find((x) => x.locale === l);
          return [
            l,
            t
              ? { title: t.title, slug: t.slug, status: t.status, updatedAt: t.updatedAt, completeness: completeness(t, p.systemKey === "home").percent }
              : null,
          ];
        }),
      ),
    }));
    res.json({ ...paged(items, total, page, pageSize), locales });
  }),
);

adminPagesRouter.post(
  "/",
  requirePermission("pages.create"),
  ah(async (req, res) => {
    const body = parseBody(
      z.object({
        template: z.enum(TEMPLATES),
        locale: z.string(),
        title: z.string().trim().min(1).max(160),
        slug: translationInput.shape.slug.default(""), // managed by the server: made from the title when empty
      }),
      req,
    );
    await localeParam(body.locale);
    if (!body.slug) body.slug = await freeSlug(body.title, async (s) => Boolean(await prisma.pageTranslation.findUnique({ where: { locale_slug: { locale: body.locale, slug: s } } })));
    const created = await prisma.$transaction(async (tx) => {
      const page = await tx.page.create({ data: { template: body.template } });
      const t = await tx.pageTranslation.create({
        data: { pageId: page.id, locale: body.locale, title: body.title, slug: body.slug, updatedBy: req.auth!.user.id, seo: {} },
      });
      await snapshotVersion(tx, t.id, req.auth!.user.id);
      return page;
    });
    await audit(req, "page.create", "page", created.id, body);
    res.status(201).json({ id: created.id });
  }),
);

adminPagesRouter.get(
  "/:id",
  requirePermission("pages.view"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const page = await prisma.page.findFirst({
      where: { id, deletedAt: null },
      include: {
        translations: {
          include: {
            sections: { orderBy: { sortOrder: "asc" } },
            versions: { orderBy: { version: "desc" }, take: 30, select: { id: true, version: true, createdAt: true, createdBy: true } },
          },
        },
      },
    });
    if (!page) throw notFound("Page");
    const userIds = [...new Set(page.translations.flatMap((t) => [t.updatedBy, t.reviewedBy, t.draftUpdatedBy, ...t.versions.map((v) => v.createdBy)]).filter(Boolean))] as string[];
    const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
    const names = Object.fromEntries(users.map((u) => [u.id, u.name]));
    const isHome = page.systemKey === "home";
    res.json({
      id: page.id,
      systemKey: page.systemKey,
      template: page.template,
      requiresReview: (REVIEWED_TEMPLATES as readonly string[]).includes(page.template),
      locales: await enabledLocales(),
      aiAvailable: await aiAvailable(),
      translations: Object.fromEntries(
        page.translations.map((t) => {
          const d = t.draft as { title: string; slug: string; summary: string; seo: object; sections: { type: string; isVisible: boolean; publishAt: string | null; unpublishAt: string | null; data: unknown }[] } | null;
          return [
          t.locale,
          {
            id: t.id,
            // The editor works on the staged draft when there is one; the live values stay available.
            title: d?.title ?? t.title,
            slug: d?.slug ?? t.slug,
            summary: d?.summary ?? t.summary ?? "",
            seo: d?.seo ?? t.seo ?? {},
            draft: d ? { updatedAt: t.draftUpdatedAt, updatedBy: t.draftUpdatedBy ? names[t.draftUpdatedBy] ?? null : null, liveTitle: t.title, liveSlug: t.slug } : null,
            status: t.status,
            publishAt: t.publishAt,
            isLive: isLive(t),
            path: localePath(t.locale, t.slug),
            reviewedAt: t.reviewedAt,
            reviewedBy: t.reviewedBy ? names[t.reviewedBy] ?? null : null,
            updatedAt: t.updatedAt,
            updatedBy: t.updatedBy ? names[t.updatedBy] ?? null : null,
            completeness: completeness(t, isHome),
            aiGeneratedAt: t.aiGeneratedAt,
            sections: d
              ? d.sections.map((s, i) => ({ id: `draft-${i}`, type: s.type, isVisible: s.isVisible, publishAt: s.publishAt, unpublishAt: s.unpublishAt, data: s.data }))
              : t.sections.map((s) => ({ id: s.id, type: s.type, isVisible: s.isVisible, publishAt: s.publishAt, unpublishAt: s.unpublishAt, data: s.data })),
            versions: t.versions.map((v) => ({ ...v, createdBy: v.createdBy ? names[v.createdBy] ?? null : null })),
          },
        ];
        }),
      ),
    });
  }),
);

adminPagesRouter.put(
  "/:id",
  requirePermission("pages.manage"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const body = parseBody(z.object({ template: z.enum(TEMPLATES), sortOrder: z.number().int().min(0).max(10000) }), req);
    const page = await prisma.page.findFirst({ where: { id, deletedAt: null } });
    if (!page) throw notFound("Page");
    if (page.systemKey && body.template !== page.template) throw badRequest("The template of a system page cannot be changed");
    await prisma.page.update({ where: { id }, data: body });
    await audit(req, "page.update", "page", id, { before: { template: page.template, sortOrder: page.sortOrder }, after: body });
    res.json({ ok: true });
  }),
);

/**
 * Saves one language version. Other languages are never touched (spec §19.3).
 * Editing a live translation requires publish permission because changes go live immediately.
 */
adminPagesRouter.put(
  "/:id/translations/:locale",
  requirePermission("pages.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locale = await localeParam(req.params.locale);
    const body = translationInput.parse(req.body);
    const page = await prisma.page.findFirst({ where: { id, deletedAt: null }, include: { translations: true } });
    if (!page) throw notFound("Page");
    const existing = page.translations.find((t) => t.locale === locale);
    if (page.systemKey === "home" && body.slug !== "") throw badRequest("The homepage slug must stay empty");
    if (page.systemKey !== "home" && body.slug === "") {
      // Slugs are not edited in the admin: keep the current one, or make one from the title for a new language.
      body.slug = existing?.slug || (await freeSlug(body.title, async (s) => Boolean(await prisma.pageTranslation.findFirst({ where: { locale, slug: s, NOT: { pageId: id } } }))));
    }
    const clash = await prisma.pageTranslation.findUnique({ where: { locale_slug: { locale, slug: body.slug } } });
    if (clash && clash.pageId !== id) throw conflict(`The address ${localePath(locale, body.slug)} is already used by another page`);
    prepareSections(body.sections); // validates the sections before anything is stored

    // A live version is never changed in place: the edit is staged as a draft until a publisher publishes it.
    if (existing && isLive(existing)) {
      await prisma.pageTranslation.update({ where: { id: existing.id }, data: { draft: body as object, draftUpdatedAt: new Date(), draftUpdatedBy: req.auth!.user.id } });
      await audit(req, "page_translation.draft", "page_translation", existing.id, { locale, title: body.title, slug: body.slug });
      res.json({ ok: true, staged: true });
      return;
    }

    const saved = await prisma.$transaction(async (tx) => {
      const t = existing ?? (await tx.pageTranslation.create({ data: { title: body.title, slug: body.slug, pageId: id, locale, seo: {} } }));
      const version = await applyTranslationContent(tx, t.id, body, req.auth!.user.id);
      return { t, version };
    });
    const sections = body.sections;
    await audit(req, existing ? "page_translation.update" : "page_translation.create", "page_translation", saved.t.id, {
      locale, version: saved.version, title: body.title, slug: body.slug, sections: sections.length,
    });
    res.json({ ok: true, version: saved.version });
  }),
);

adminPagesRouter.post(
  "/:id/translations/:locale/transition",
  requirePermission("pages.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locale = await localeParam(req.params.locale);
    const { to, publishAt } = parseBody(
      z.object({ to: z.enum(["DRAFT", "IN_REVIEW", "SCHEDULED", "PUBLISHED", "ARCHIVED"]), publishAt: z.iso.datetime().optional() }),
      req,
    );
    const t = await prisma.pageTranslation.findFirst({
      where: { pageId: id, locale, page: { deletedAt: null } },
      include: { page: true, versions: { orderBy: { version: "desc" }, take: 1 }, _count: { select: { sections: true } } },
    });
    if (!t) throw notFound("Language version");
    if (!canTransition("publication", t.status, to)) throw conflict(`A ${t.status} page cannot move to ${to}`);
    assertCan(req, `pages.${transitionPermission("publication", to)}` as PermissionKey);

    if (to === "PUBLISHED" || to === "SCHEDULED") {
      if (t._count.sections === 0) throw badRequest("Add content before publishing");
      if ((REVIEWED_TEMPLATES as readonly string[]).includes(t.page.template)) {
        const lastChange = t.versions[0]?.createdAt ?? t.updatedAt;
        if (!t.reviewedAt || t.reviewedAt < lastChange) {
          throw new AppError(
            409, "REVIEW_REQUIRED", "This legal/medical page must be approved by a Medical Content Reviewer after its last change",
          );
        }
      }
    }
    if (to === "SCHEDULED" && (!publishAt || new Date(publishAt) <= new Date())) throw badRequest("Choose a publication date in the future");

    await prisma.$transaction(async (tx) => {
      await tx.pageTranslation.update({
        where: { id: t.id },
        data: { status: to, publishAt: to === "SCHEDULED" ? new Date(publishAt!) : to === "PUBLISHED" ? new Date() : t.publishAt },
      });
      // Going offline: a pending draft becomes the working content (nothing is lost).
      if (t.draft && (to === "DRAFT" || to === "ARCHIVED")) await applyTranslationContent(tx, t.id, t.draft as never, req.auth!.user.id);
    });
    await audit(req, "page_translation.transition", "page_translation", t.id, { locale, from: t.status, to, publishAt });
    res.json({ ok: true, status: to });
  }),
);

/** Publishes the staged draft of a live version (as a new version). Reviewed templates need approval after the draft's last change. */
adminPagesRouter.post(
  "/:id/translations/:locale/draft/publish",
  requirePermission("pages.publish"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locale = await localeParam(req.params.locale);
    const t = await prisma.pageTranslation.findFirst({ where: { pageId: id, locale, page: { deletedAt: null } }, include: { page: true } });
    if (!t?.draft) throw notFound("Draft");
    if ((REVIEWED_TEMPLATES as readonly string[]).includes(t.page.template) && (!t.reviewedAt || !t.draftUpdatedAt || t.reviewedAt < t.draftUpdatedAt)) {
      throw new AppError(409, "REVIEW_REQUIRED", "These changes must be approved by a Medical Content Reviewer before they go live");
    }
    const body = translationInput.parse(t.draft);
    const clash = await prisma.pageTranslation.findUnique({ where: { locale_slug: { locale, slug: body.slug } } });
    if (clash && clash.pageId !== id) throw conflict(`The address ${localePath(locale, body.slug)} is already used by another page`);
    const version = await prisma.$transaction((tx) => applyTranslationContent(tx, t.id, body, req.auth!.user.id));
    await audit(req, "page_translation.draft_publish", "page_translation", t.id, { locale, version });
    res.json({ ok: true, version });
  }),
);

adminPagesRouter.delete(
  "/:id/translations/:locale/draft",
  requirePermission("pages.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locale = await localeParam(req.params.locale);
    const r = await prisma.pageTranslation.updateMany({ where: { pageId: id, locale, draft: { not: Prisma.DbNull } }, data: { draft: Prisma.DbNull, draftUpdatedAt: null, draftUpdatedBy: null } });
    if (!r.count) throw notFound("Draft");
    await audit(req, "page_translation.draft_discard", "page_translation", id, { locale });
    res.status(204).end();
  }),
);

adminPagesRouter.post(
  "/:id/translations/:locale/approve",
  requirePermission("pages.approve"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locale = await localeParam(req.params.locale);
    const t = await prisma.pageTranslation.findFirst({ where: { pageId: id, locale } });
    if (!t) throw notFound("Language version");
    await prisma.pageTranslation.update({ where: { id: t.id }, data: { reviewedBy: req.auth!.user.id, reviewedAt: new Date() } });
    await audit(req, "page_translation.approve", "page_translation", t.id, { locale });
    res.json({ ok: true });
  }),
);

adminPagesRouter.get(
  "/:id/translations/:locale/versions/:version",
  requirePermission("pages.view"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locale = await localeParam(req.params.locale);
    const v = await prisma.pageVersion.findFirst({
      where: { version: Number(req.params.version), pageTranslation: { pageId: id, locale } },
    });
    if (!v) throw notFound("Version");
    res.json(v);
  }),
);

adminPagesRouter.post(
  "/:id/translations/:locale/versions/:version/restore",
  requirePermission("pages.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locale = await localeParam(req.params.locale);
    const v = await prisma.pageVersion.findFirst({
      where: { version: Number(req.params.version), pageTranslation: { pageId: id, locale } },
      include: { pageTranslation: true },
    });
    if (!v) throw notFound("Version");
    if (isLive(v.pageTranslation) && !can(req, "pages.publish")) throw forbidden("This language version is live; only publishers may restore it");
    const raw = v.snapshot as Record<string, unknown>;
    const snap = translationInput.parse({ ...raw, summary: raw.summary ?? "", seo: raw.seo ?? {} });
    const clash = await prisma.pageTranslation.findUnique({ where: { locale_slug: { locale, slug: snap.slug } } });
    if (clash && clash.pageId !== id) throw conflict("The slug of that version is now used by another page");
    const sections = prepareSections(snap.sections);
    const version = await prisma.$transaction(async (tx) => {
      await tx.pageTranslation.update({
        where: { id: v.pageTranslationId },
        data: { title: snap.title, slug: snap.slug, summary: snap.summary || null, seo: snap.seo, updatedBy: req.auth!.user.id },
      });
      await tx.pageSection.deleteMany({ where: { pageTranslationId: v.pageTranslationId } });
      if (sections.length) await tx.pageSection.createMany({ data: sections.map((s) => ({ ...s, pageTranslationId: v.pageTranslationId })) });
      return snapshotVersion(tx, v.pageTranslationId, req.auth!.user.id);
    });
    await audit(req, "page_translation.restore", "page_translation", v.pageTranslationId, { locale, restoredVersion: v.version, newVersion: version });
    res.json({ ok: true, version });
  }),
);

adminPagesRouter.delete(
  "/:id",
  requirePermission("pages.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const page = await prisma.page.findFirst({ where: { id, deletedAt: null } });
    if (!page) throw notFound("Page");
    if (page.systemKey) throw badRequest("System pages cannot be deleted; unpublish them instead");
    const linked = await prisma.menuItem.count({ where: { pageId: id } });
    if (linked) throw conflict(`This page is used in ${linked} menu item(s). Remove it from the menus first.`);
    // Soft delete; free the slugs so the addresses can be reused (restorable via audit log + versions).
    await prisma.$transaction(async (tx) => {
      await tx.page.update({ where: { id }, data: { deletedAt: new Date() } });
      const translations = await tx.pageTranslation.findMany({ where: { pageId: id } });
      for (const t of translations) {
        await tx.pageTranslation.update({
          where: { id: t.id },
          data: { status: "ARCHIVED", slug: `${t.slug}--deleted-${id.slice(-8)}` },
        });
      }
    });
    await audit(req, "page.delete", "page", id);
    res.status(204).end();
  }),
);

/* ───── AI translation draft (optional, off by default) ───── */

adminPagesRouter.post(
  "/:id/translations/:locale/ai-translate",
  requirePermission("pages.edit"),
  ah(async (req, res) => {
    await assertAiAvailable();
    const id = uuidParam(req);
    const locale = await localeParam(req.params.locale);
    const { from, overwrite } = parseBody(z.object({ from: z.string().min(2).max(10), overwrite: z.boolean().default(false) }), req);
    if (from === locale) throw badRequest("Choose another source language");
    const page = await prisma.page.findFirst({ where: { id, deletedAt: null }, include: { translations: { include: { sections: { orderBy: { sortOrder: "asc" } } } } } });
    if (!page) throw notFound("Page");
    const src = page.translations.find((t) => t.locale === from);
    if (!src) throw badRequest("The source language version does not exist");
    const target = page.translations.find((t) => t.locale === locale);
    if (target && !overwrite) throw conflict("This language version already exists. Confirm to replace its content with a new AI draft.");
    // Source = what the editor currently sees (the staged draft if there is one).
    const draft = src.draft as TranslationInput | null;
    const source: TranslationInput = draft ?? {
      title: src.title, slug: src.slug, summary: src.summary ?? "", seo: (src.seo ?? {}) as TranslationInput["seo"],
      sections: src.sections.map((x) => ({ type: x.type, isVisible: x.isVisible, publishAt: x.publishAt?.toISOString() ?? null, unpublishAt: x.unpublishAt?.toISOString() ?? null, data: x.data })),
    };
    const translated = await translateContent(
      { title: source.title, summary: source.summary, seo: source.seo, sections: source.sections.map((x) => ({ type: x.type, data: x.data })) } as never,
      from, locale, `Web page "${source.title}" (template: ${page.template}).`,
    ) as unknown as { title: string; summary: string; seo: TranslationInput["seo"]; sections: { data: unknown }[] };
    let slug = page.systemKey === "home" ? "" : slugify(translated.title);
    for (let n = 2; slug && (await prisma.pageTranslation.findFirst({ where: { locale, slug, NOT: { pageId: id } } })); n++) slug = `${slugify(translated.title)}-${n}`;
    const body = translationInput.parse({ title: translated.title, slug: target && isLive(target) ? target.slug : slug, summary: translated.summary, seo: translated.seo, sections: source.sections.map((x, i) => ({ ...x, data: translated.sections[i]!.data })) });
    if (target && isLive(target)) {
      await prisma.pageTranslation.update({ where: { id: target.id }, data: { draft: body as object, draftUpdatedAt: new Date(), draftUpdatedBy: req.auth!.user.id, aiGeneratedAt: new Date() } });
    } else {
      await prisma.$transaction(async (tx) => {
        const t = target ?? (await tx.pageTranslation.create({ data: { pageId: id, locale, title: body.title, slug: body.slug, seo: {} } }));
        await applyTranslationContent(tx, t.id, body, req.auth!.user.id);
        await tx.pageTranslation.update({ where: { id: t.id }, data: { aiGeneratedAt: new Date(), translationStatus: "DRAFT" } });
      });
    }
    await audit(req, "page_translation.ai_draft", "page", id, { from, to: locale, model: AI_MODEL });
    res.json({ ok: true, staged: Boolean(target && isLive(target)) });
  }),
);

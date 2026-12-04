// Blog / knowledge centre (spec §22). Same publication rules as pages: languages publish independently,
// live versions are edited only by publishers, and posts that need medical review cannot be published
// until a Medical Content Reviewer has approved the latest content.
import { Router } from "express";
import { z } from "zod";
import { canTransition, FLAT_SLUG_PATTERN, ROUTE_SEGMENTS, slugify, transitionPermission, type PermissionKey } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { ah, AppError, badRequest, conflict, forbidden, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { assertCan, can, requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { sanitizeRichText } from "../../core/sanitize.js";
import { enabledLocales } from "../languages/service.js";
import { getSettingsMap } from "../settings/service.js";
import { isLive, seoSchema } from "../pages/service.js";
import { mediaUrls } from "../catalogue/service.js";
import { redirectOnSlugChange } from "../redirects/routes.js";
import { AI_MODEL, aiAvailable, assertAiAvailable, translateContent } from "../ai/translate.js";

export const adminBlogRouter = Router();
export const publicBlogRouter = Router();

export const BLOG_CATEGORIES = ["NEWS", "KNOWLEDGE", "PRODUCTS", "REGULATION", "TRAVEL", "TIPS"] as const;
export const blogPath = (locale: string, slug: string) => `/${locale}/${ROUTE_SEGMENTS.blog[locale as "nl" | "en"] ?? ROUTE_SEGMENTS.blog.en}/${slug}`;
const WORDS_PER_MINUTE = 200;
/** JSON comparison independent of key order (PostgreSQL jsonb reorders object keys). */
const canonical = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const readingMinutes = (html: string) => Math.max(1, Math.round(html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length / WORDS_PER_MINUTE));

const postInput = z.object({
  categoryKey: z.enum(BLOG_CATEGORIES),
  requiresMedicalReview: z.boolean(),
  isFeatured: z.boolean().default(false),
  featuredImageId: z.uuid().nullable().default(null),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
});
const translationInput = z.object({
  title: z.string().trim().min(1, "Title is required").max(160),
  slug: z.string().trim().max(160).default(""),
  excerpt: z.string().trim().max(400).default(""),
  body: z.string().max(200_000),
  sources: z.array(z.object({ title: z.string().trim().min(1).max(300), url: z.union([z.literal(""), z.url()]).default("") })).max(30).default([]),
  seo: seoSchema,
});

/* ───── Admin ───── */

adminBlogRouter.get(
  "/",
  requirePermission("blog.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ category: z.enum(BLOG_CATEGORIES).optional(), status: z.string().max(20).optional(), review: z.enum(["pending"]).optional() }), req);
    const where = {
      deletedAt: null,
      ...(f.category ? { categoryKey: f.category } : {}),
      ...(f.status ? { translations: { some: { status: f.status as never } } } : {}),
      ...(f.review ? { requiresMedicalReview: true, translations: { some: { status: { in: ["IN_REVIEW" as const, "DRAFT" as const] } } } } : {}),
      ...(f.q ? { translations: { some: { title: { contains: f.q, mode: "insensitive" as const } } } } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.blogPost.count({ where }),
      prisma.blogPost.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize, include: { translations: true } }),
    ]);
    const locales = await enabledLocales();
    res.json({
      ...paged(rows.map((p) => ({
        id: p.id, categoryKey: p.categoryKey, requiresMedicalReview: p.requiresMedicalReview, isFeatured: p.isFeatured, updatedAt: p.updatedAt,
        title: (p.translations.find((t) => t.locale === "nl") ?? p.translations[0])?.title ?? "",
        translations: Object.fromEntries(locales.map((l) => { const t = p.translations.find((x) => x.locale === l); return [l, t ? { status: t.status, live: isLive(t), reviewed: Boolean(t.reviewedAt && t.reviewedAt >= t.contentChangedAt), publishAt: t.publishAt } : null]; })),
      })), total, f.page, f.pageSize),
      locales,
    });
  }),
);

adminBlogRouter.post(
  "/",
  requirePermission("blog.create"),
  ah(async (req, res) => {
    const b = parseBody(postInput.extend({ locale: z.enum(["nl", "en"]).default("nl"), title: z.string().trim().min(1).max(160) }), req);
    const slug = slugify(b.title);
    if (await prisma.blogTranslation.findUnique({ where: { locale_slug: { locale: b.locale, slug } } })) throw conflict(`An article with the address “${slug}” already exists`);
    const post = await prisma.blogPost.create({
      data: {
        categoryKey: b.categoryKey, requiresMedicalReview: b.requiresMedicalReview, isFeatured: b.isFeatured, featuredImageId: b.featuredImageId, tags: b.tags, authorId: req.auth!.user.id,
        translations: { create: { locale: b.locale, title: b.title, slug, body: "", updatedBy: req.auth!.user.id } },
      },
    });
    await audit(req, "blog.create", "blog_post", post.id);
    res.status(201).json({ id: post.id });
  }),
);

adminBlogRouter.get(
  "/:id",
  requirePermission("blog.view"),
  ah(async (req, res) => {
    const p = await prisma.blogPost.findFirst({ where: { id: uuidParam(req), deletedAt: null }, include: { translations: true } });
    if (!p) throw notFound("Article");
    const userIds = [...new Set([p.authorId, ...p.translations.flatMap((t) => [t.reviewedBy, t.updatedBy])].filter(Boolean))] as string[];
    const [users, image] = await Promise.all([
      prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true } }),
      p.featuredImageId ? prisma.media.findUnique({ where: { id: p.featuredImageId } }) : null,
    ]);
    const name = (id: string | null) => { const u = users.find((x) => x.id === id); return u ? `${u.firstName} ${u.lastName}` : null; };
    res.json({
      ...p, author: name(p.authorId), locales: await enabledLocales(), aiAvailable: await aiAvailable(),
      image: image ? { id: image.id, ...mediaUrls(image, "nl") } : null,
      translations: Object.fromEntries(p.translations.map((t) => [t.locale, {
        ...t, live: isLive(t), path: blogPath(t.locale, t.slug), reviewedByName: name(t.reviewedBy), updatedByName: name(t.updatedBy),
        reviewValid: Boolean(t.reviewedAt && t.reviewedAt >= t.contentChangedAt),
      }])),
    });
  }),
);

adminBlogRouter.put(
  "/:id",
  requirePermission("blog.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(postInput, req);
    const before = await prisma.blogPost.findFirst({ where: { id, deletedAt: null }, include: { translations: true } });
    if (!before) throw notFound("Article");
    if (before.translations.some((t) => isLive(t)) && !can(req, "blog.publish")) throw forbidden("This article is live. Only publishers may change it.");
    // Turning medical review on makes existing approvals irrelevant; turning it off needs approval rights.
    if (before.requiresMedicalReview && !b.requiresMedicalReview) assertCan(req, "blog.approve");
    await prisma.blogPost.update({ where: { id }, data: b });
    await audit(req, "blog.update", "blog_post", id, { requiresMedicalReview: b.requiresMedicalReview });
    res.json({ ok: true });
  }),
);

adminBlogRouter.put(
  "/:id/translations/:locale",
  requirePermission("blog.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locale = String(req.params.locale);
    if (!(await enabledLocales(true)).includes(locale)) throw badRequest("Unknown language");
    const b = parseBody(translationInput, req);
    const slug = slugify(b.slug || b.title);
    if (!FLAT_SLUG_PATTERN.test(slug)) throw badRequest("Invalid web address");
    const post = await prisma.blogPost.findFirst({ where: { id, deletedAt: null }, include: { translations: true } });
    if (!post) throw notFound("Article");
    const existing = post.translations.find((t) => t.locale === locale);
    if (existing && isLive(existing) && !can(req, "blog.publish")) throw forbidden("This language version is live. Only publishers may change it; move it back to draft first.");
    const clash = await prisma.blogTranslation.findFirst({ where: { locale, slug, NOT: { postId: id } } });
    if (clash) throw conflict(`Another article already uses the address “${slug}”`);
    const body = sanitizeRichText(b.body);
    const contentChanged = !existing || existing.title !== b.title || existing.body !== body || canonical(existing.sources ?? []) !== canonical(b.sources) || (existing.excerpt ?? "") !== b.excerpt;
    // Live medical content never changes without a new review: move it back to review first.
    if (contentChanged && existing && isLive(existing) && post.requiresMedicalReview) {
      throw new AppError(409, "REVIEW_REQUIRED", "This medical article is live. Move it back to review before changing its content; it can be published again after approval.");
    }
    const data = {
      title: b.title, slug, excerpt: b.excerpt || null, body, sources: b.sources, seo: b.seo, updatedBy: req.auth!.user.id, aiGeneratedAt: null,
      ...(contentChanged ? { contentChangedAt: new Date() } : {}),
    };
    await prisma.blogTranslation.upsert({ where: { postId_locale: { postId: id, locale } }, create: { postId: id, locale, ...data }, update: data });
    await redirectOnSlugChange(existing ? blogPath(locale, existing.slug) : null, blogPath(locale, slug), Boolean(existing && isLive(existing)));
    await prisma.blogPost.update({ where: { id }, data: { updatedAt: new Date() } });
    await audit(req, "blog.translation_save", "blog_post", id, { locale, contentChanged });
    res.json({ ok: true, reviewReset: Boolean(contentChanged && existing?.reviewedAt) });
  }),
);

adminBlogRouter.post(
  "/:id/translations/:locale/transition",
  requirePermission("blog.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locale = String(req.params.locale);
    const { to, publishAt } = parseBody(z.object({ to: z.enum(["DRAFT", "IN_REVIEW", "SCHEDULED", "PUBLISHED", "ARCHIVED"]), publishAt: z.iso.datetime().optional() }), req);
    const t = await prisma.blogTranslation.findFirst({ where: { postId: id, locale, post: { deletedAt: null } }, include: { post: true } });
    if (!t) throw notFound("Language version");
    if (!canTransition("publication", t.status, to)) throw conflict(`A ${t.status} article cannot move to ${to}`);
    assertCan(req, `blog.${transitionPermission("publication", to)}` as PermissionKey);
    if (to === "PUBLISHED" || to === "SCHEDULED") {
      if (t.body.replace(/<[^>]+>/g, "").trim().length < 50) throw badRequest("Write the article before publishing");
      if (t.post.requiresMedicalReview && (!t.reviewedAt || t.reviewedAt < t.contentChangedAt)) {
        throw new AppError(409, "REVIEW_REQUIRED", "This article must be approved by a Medical Content Reviewer after its last change");
      }
    }
    if (to === "SCHEDULED" && (!publishAt || new Date(publishAt) <= new Date())) throw badRequest("Choose a publication date in the future");
    const when = to === "SCHEDULED" ? new Date(publishAt!) : to === "PUBLISHED" ? new Date() : t.publishAt;
    await prisma.blogTranslation.update({ where: { id: t.id }, data: { status: to, publishAt: when, ...((to === "PUBLISHED" || to === "SCHEDULED") && !t.publishedAt ? { publishedAt: when } : {}) } });
    await audit(req, "blog.transition", "blog_post", id, { locale, from: t.status, to });
    res.json({ ok: true });
  }),
);

adminBlogRouter.post(
  "/:id/translations/:locale/approve",
  requirePermission("blog.approve"),
  ah(async (req, res) => {
    const t = await prisma.blogTranslation.findFirst({ where: { postId: uuidParam(req), locale: String(req.params.locale) } });
    if (!t) throw notFound("Language version");
    if (t.body.replace(/<[^>]+>/g, "").trim().length < 50) throw badRequest("There is nothing to review yet");
    await prisma.blogTranslation.update({ where: { id: t.id }, data: { reviewedBy: req.auth!.user.id, reviewedAt: new Date() } });
    await audit(req, "blog.approve", "blog_post", t.postId, { locale: t.locale });
    res.json({ ok: true });
  }),
);

adminBlogRouter.delete(
  "/:id",
  requirePermission("blog.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    await prisma.blogPost.update({ where: { id }, data: { deletedAt: new Date() } });
    await prisma.blogTranslation.updateMany({ where: { postId: id }, data: { status: "ARCHIVED" } });
    await audit(req, "blog.delete", "blog_post", id);
    res.status(204).end();
  }),
);

/* ───── Public ───── */

const liveWhere = (locale: string) => ({
  locale,
  post: { deletedAt: null },
  OR: [{ status: "PUBLISHED" as const, publishAt: { lte: new Date() } }, { status: "PUBLISHED" as const, publishAt: null }, { status: "SCHEDULED" as const, publishAt: { lte: new Date() } }],
});

async function blogEnabled() {
  return Boolean((await getSettingsMap(["features"])).features?.blog);
}

publicBlogRouter.get(
  "/",
  ah(async (req, res) => {
    const f = parseQuery(z.object({ locale: z.string().max(10), category: z.enum(BLOG_CATEGORIES).optional(), page: z.coerce.number().int().min(1).default(1), q: z.string().trim().max(100).optional() }), req);
    if (!(await blogEnabled())) { res.json({ items: [], total: 0, page: 1, pageCount: 1, enabled: false }); return; }
    const pageSize = 12;
    const where = { ...liveWhere(f.locale), ...(f.category ? { post: { deletedAt: null, categoryKey: f.category } } : {}), ...(f.q ? { AND: [{ OR: [{ title: { contains: f.q, mode: "insensitive" as const } }, { excerpt: { contains: f.q, mode: "insensitive" as const } }] }] } : {}) };
    const [total, rows] = await Promise.all([
      prisma.blogTranslation.count({ where }),
      prisma.blogTranslation.findMany({ where, orderBy: [{ publishedAt: "desc" }, { publishAt: "desc" }], skip: (f.page - 1) * pageSize, take: pageSize, include: { post: true } }),
    ]);
    const media = await prisma.media.findMany({ where: { id: { in: rows.map((r) => r.post.featuredImageId).filter(Boolean) as string[] } } });
    res.set("Cache-Control", "public, max-age=60");
    res.json({
      ...paged(rows.map((t) => {
        const m = media.find((x) => x.id === t.post.featuredImageId);
        return { slug: t.slug, path: blogPath(t.locale, t.slug), title: t.title, excerpt: t.excerpt, category: t.post.categoryKey, isFeatured: t.post.isFeatured, publishedAt: t.publishedAt ?? t.publishAt, readingMinutes: readingMinutes(t.body), image: m ? mediaUrls(m, f.locale) : null };
      }), total, f.page, pageSize),
      enabled: true,
    });
  }),
);

publicBlogRouter.get(
  "/:slug",
  ah(async (req, res) => {
    const locale = String(req.query.locale ?? "nl");
    if (!(await blogEnabled())) throw notFound("Article");
    const t = await prisma.blogTranslation.findFirst({ where: { ...liveWhere(locale), slug: String(req.params.slug) }, include: { post: { include: { translations: true } } } });
    if (!t) throw notFound("Article");
    const [image, reviewer, author, related] = await Promise.all([
      t.post.featuredImageId ? prisma.media.findUnique({ where: { id: t.post.featuredImageId } }) : null,
      t.reviewedBy ? prisma.user.findUnique({ where: { id: t.reviewedBy }, select: { firstName: true, lastName: true } }) : null,
      t.post.authorId ? prisma.user.findUnique({ where: { id: t.post.authorId }, select: { firstName: true, lastName: true } }) : null,
      prisma.blogTranslation.findMany({ where: { ...liveWhere(locale), post: { deletedAt: null, categoryKey: t.post.categoryKey }, NOT: { id: t.id } }, orderBy: { publishedAt: "desc" }, take: 3 }),
    ]);
    const now = new Date();
    res.set("Cache-Control", "public, max-age=60");
    res.json({
      title: t.title, slug: t.slug, excerpt: t.excerpt, body: t.body, sources: t.sources ?? [], seo: t.seo ?? {}, category: t.post.categoryKey, tags: t.post.tags,
      publishedAt: t.publishedAt ?? t.publishAt, updatedAt: t.contentChangedAt, readingMinutes: readingMinutes(t.body),
      author: author ? `${author.firstName} ${author.lastName}` : null,
      // Medical articles show who reviewed them and when (spec §22), only while the review is current.
      medicalReview: t.post.requiresMedicalReview && t.reviewedAt && t.reviewedAt >= t.contentChangedAt ? { by: reviewer ? `${reviewer.firstName} ${reviewer.lastName}` : null, at: t.reviewedAt } : null,
      image: image ? mediaUrls(image, locale) : null,
      alternates: t.post.translations.filter((o) => isLive(o, now)).map((o) => ({ locale: o.locale, path: blogPath(o.locale, o.slug) })),
      related: related.map((r) => ({ title: r.title, path: blogPath(r.locale, r.slug), excerpt: r.excerpt })),
    });
  }),
);

/** Sitemap entries for live articles. */
export async function blogSitemapEntries() {
  if (!(await blogEnabled())) return [];
  const now = new Date();
  const posts = await prisma.blogPost.findMany({ where: { deletedAt: null }, include: { translations: true } });
  return posts.flatMap((p) => {
    const live = p.translations.filter((t) => isLive(t, now) && !String((t.seo as { robots?: string } | null)?.robots ?? "").startsWith("noindex"));
    return live.map((t) => ({ path: blogPath(t.locale, t.slug), lastModified: t.updatedAt, alternates: live.map((o) => ({ locale: o.locale, path: blogPath(o.locale, o.slug) })) }));
  });
}

/* ───── AI translation draft (optional, off by default) ───── */

adminBlogRouter.post(
  "/:id/translations/:locale/ai-translate",
  requirePermission("blog.edit"),
  ah(async (req, res) => {
    await assertAiAvailable();
    const id = uuidParam(req);
    const locale = String(req.params.locale);
    if (!(await enabledLocales(true)).includes(locale)) throw badRequest("Unknown language");
    const { from, overwrite } = parseBody(z.object({ from: z.string().min(2).max(10), overwrite: z.boolean().default(false) }), req);
    if (from === locale) throw badRequest("Choose another source language");
    const post = await prisma.blogPost.findFirst({ where: { id, deletedAt: null }, include: { translations: true } });
    if (!post) throw notFound("Article");
    const src = post.translations.find((t) => t.locale === from);
    if (!src) throw badRequest("The source language version does not exist");
    const target = post.translations.find((t) => t.locale === locale);
    if (target && isLive(target)) throw conflict("This language version is live. Move it back to draft before replacing it with an AI draft.");
    if (target && !overwrite) throw conflict("This language version already exists. Confirm to replace its content with a new AI draft.");
    const out = await translateContent(
      { title: src.title, excerpt: src.excerpt ?? "", body: src.body, sources: (src.sources ?? []) as never, seo: (src.seo ?? {}) as never } as never,
      from, locale, `Knowledge-centre article "${src.title}" (category ${post.categoryKey}${post.requiresMedicalReview ? ", medical content" : ""}).`,
    ) as unknown as { title: string; excerpt: string; body: string; sources: unknown; seo: unknown };
    let slug = slugify(out.title);
    for (let n = 2; await prisma.blogTranslation.findFirst({ where: { locale, slug, NOT: { postId: id } } }); n++) slug = `${slugify(out.title)}-${n}`;
    const data = { title: out.title.slice(0, 160), slug, excerpt: out.excerpt || null, body: sanitizeRichText(out.body), sources: out.sources as object, seo: out.seo as object, status: "DRAFT" as const, contentChangedAt: new Date(), aiGeneratedAt: new Date(), updatedBy: req.auth!.user.id, reviewedAt: null, reviewedBy: null };
    await prisma.blogTranslation.upsert({ where: { postId_locale: { postId: id, locale } }, create: { postId: id, locale, ...data }, update: data });
    await audit(req, "blog.ai_draft", "blog_post", id, { from, to: locale, model: AI_MODEL });
    res.json({ ok: true });
  }),
);

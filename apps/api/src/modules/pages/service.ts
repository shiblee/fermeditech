import { z } from "zod";
import { parseBlock, SLUG_PATTERN, type BlockType } from "@fermeditech/shared";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma, type Tx } from "../../core/db.js";
import { badRequest } from "../../core/errors.js";
import { sanitizeRichText } from "../../core/sanitize.js";

/** Templates whose content needs Medical Content Reviewer approval and never falls back to another language. */
export const REVIEWED_TEMPLATES = ["legal", "medical"] as const;
export const TEMPLATES = ["default", "service", "legal", "medical", "landing"] as const;

export const seoSchema = z
  .object({
    title: z.string().trim().max(70).default(""),
    description: z.string().trim().max(170).default(""),
    canonical: z.string().trim().max(300).default(""),
    ogTitle: z.string().trim().max(90).default(""),
    ogDescription: z.string().trim().max(200).default(""),
    ogImage: z.string().trim().max(500).default(""),
    robots: z.enum(["index,follow", "noindex,follow", "noindex,nofollow"]).default("index,follow"),
  })
  .default({ title: "", description: "", canonical: "", ogTitle: "", ogDescription: "", ogImage: "", robots: "index,follow" });

export const sectionInput = z.object({
  type: z.string(),
  isVisible: z.boolean().default(true),
  publishAt: z.iso.datetime().nullable().default(null),
  unpublishAt: z.iso.datetime().nullable().default(null),
  data: z.unknown(),
});

export const translationInput = z.object({
  title: z.string().trim().min(1, "Title is required").max(160),
  slug: z.string().trim().max(200).regex(SLUG_PATTERN, "Use lower-case letters, numbers, hyphens and / only"),
  summary: z.string().trim().max(400).default(""),
  seo: seoSchema,
  sections: z.array(sectionInput).max(40),
});

export type TranslationInput = z.infer<typeof translationInput>;

export function isLive(t: { status: string; publishAt: Date | null }, now = new Date()) {
  return t.status === "PUBLISHED" || (t.status === "SCHEDULED" && t.publishAt !== null && t.publishAt <= now);
}

export const localePath = (locale: string, slug: string) => (slug ? `/${locale}/${slug}` : `/${locale}`);

/** Validates each section with its schema and sanitizes rich text. Returns rows ready to insert. */
export function prepareSections(sections: TranslationInput["sections"]) {
  return sections.map((s, index) => {
    const parsed = parseBlock(s.type, s.data);
    if (!parsed.success) throw badRequest(`Section ${index + 1} (${s.type}): ${parsed.error}`);
    const data = parsed.data as Record<string, unknown>;
    if ((s.type as BlockType) === "richText") data.html = sanitizeRichText(String(data.html ?? ""));
    if (s.publishAt && s.unpublishAt && s.unpublishAt <= s.publishAt) {
      throw badRequest(`Section ${index + 1}: the end date must be after the start date`);
    }
    return {
      type: s.type,
      sortOrder: index,
      isVisible: s.isVisible,
      publishAt: s.publishAt ? new Date(s.publishAt) : null,
      unpublishAt: s.unpublishAt ? new Date(s.unpublishAt) : null,
      data: data as object,
    };
  });
}

/** Translation completeness: title, slug, SEO title, SEO description, at least one section. */
export function completeness(t: { title: string; slug: string; seo: unknown; _count?: { sections: number }; sections?: unknown[] }, isHome: boolean) {
  const seo = (t.seo ?? {}) as { title?: string; description?: string };
  const sectionCount = t._count?.sections ?? t.sections?.length ?? 0;
  const checks = {
    title: Boolean(t.title),
    slug: isHome || Boolean(t.slug),
    seoTitle: Boolean(seo.title),
    seoDescription: Boolean(seo.description),
    content: sectionCount > 0,
  };
  const missing = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
  return { percent: Math.round(((5 - missing.length) / 5) * 100), missing };
}

export async function snapshotVersion(tx: Tx, translationId: string, actorId: string | null) {
  const t = await tx.pageTranslation.findUniqueOrThrow({
    where: { id: translationId },
    include: { sections: { orderBy: { sortOrder: "asc" } } },
  });
  const last = await tx.pageVersion.aggregate({ where: { pageTranslationId: translationId }, _max: { version: true } });
  const version = (last._max.version ?? 0) + 1;
  await tx.pageVersion.create({
    data: {
      pageTranslationId: translationId,
      version,
      createdBy: actorId,
      snapshot: {
        title: t.title,
        slug: t.slug,
        summary: t.summary ?? "",
        seo: t.seo ?? {},
        sections: t.sections.map(({ type, isVisible, publishAt, unpublishAt, data }) => ({
          type,
          isVisible,
          publishAt: publishAt?.toISOString() ?? null,
          unpublishAt: unpublishAt?.toISOString() ?? null,
          data,
        })),
      } as object,
    },
  });
  return version;
}

/** Public lookup. Returns null when the page is not live in that locale. */
export async function findLivePage(locale: string, slug: string) {
  const now = new Date();
  const t = await prisma.pageTranslation.findUnique({
    where: { locale_slug: { locale, slug } },
    include: {
      page: { include: { translations: { select: { locale: true, slug: true, status: true, publishAt: true } } } },
      sections: {
        where: {
          isVisible: true,
          OR: [{ publishAt: null }, { publishAt: { lte: now } }],
          AND: [{ OR: [{ unpublishAt: null }, { unpublishAt: { gt: now } }] }],
        },
        orderBy: { sortOrder: "asc" },
      },
    },
  });
  if (!t || t.page.deletedAt || !isLive(t, now)) return null;
  return {
    id: t.page.id,
    systemKey: t.page.systemKey,
    template: t.page.template,
    locale: t.locale,
    title: t.title,
    slug: t.slug,
    summary: t.summary,
    seo: t.seo,
    updatedAt: t.updatedAt,
    reviewedAt: t.reviewedAt,
    sections: t.sections.map((s) => ({ id: s.id, type: s.type, background: s.background, data: s.data })),
    alternates: t.page.translations.filter((o) => isLive(o, now)).map((o) => ({ locale: o.locale, path: localePath(o.locale, o.slug) })),
  };
}

/** For a slug that is not live in `locale`: is it live in another language? (docs/05 §3.2) */
export async function findOtherLanguageVersions(slug: string) {
  const now = new Date();
  const rows = await prisma.pageTranslation.findMany({
    where: { slug, page: { deletedAt: null } },
    include: { page: { include: { translations: true } } },
  });
  const out: { locale: string; path: string; title: string }[] = [];
  for (const r of rows) {
    for (const t of r.page.translations) {
      if (isLive(t, now)) out.push({ locale: t.locale, path: localePath(t.locale, t.slug), title: t.title });
    }
  }
  return out;
}

/** Writes content to a translation (fields + sections) and records a version. Used for direct saves,
 *  for publishing a staged draft and for merging a draft when a page goes offline. */
export async function applyTranslationContent(tx: Tx, translationId: string, body: TranslationInput, actorId: string | null) {
  const sections = prepareSections(body.sections);
  await tx.pageTranslation.update({
    where: { id: translationId },
    data: { title: body.title, slug: body.slug, summary: body.summary || null, seo: body.seo, updatedBy: actorId, draft: Prisma.DbNull, draftUpdatedAt: null, draftUpdatedBy: null, aiGeneratedAt: null },
  });
  await tx.pageSection.deleteMany({ where: { pageTranslationId: translationId } });
  if (sections.length) await tx.pageSection.createMany({ data: sections.map((s) => ({ ...s, pageTranslationId: translationId })) });
  return snapshotVersion(tx, translationId, actorId);
}

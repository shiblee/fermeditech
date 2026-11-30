// Anonymous, cacheable endpoints used by the server-rendered website.
import { blogSitemapEntries } from "../blog/routes.js";
import { Router } from "express";
import { z } from "zod";
import { ah, badRequest } from "../../core/errors.js";
import { prisma } from "../../core/db.js";
import { defaultLocale, enabledLocales, languages } from "../languages/service.js";
import { getPublicSettings } from "../settings/service.js";
import { publicMenus } from "../menus/service.js";
import { activeAnnouncements } from "../announcements/routes.js";
import { stringBundle } from "../translations/routes.js";
import { findLivePage, findOtherLanguageVersions, isLive, localePath } from "../pages/service.js";
import { productSitemapEntries } from "../catalogue/public.routes.js";

export const publicRouter = Router();

async function localeFrom(value: unknown) {
  const locale = z.string().max(10).parse(value ?? "");
  if (!(await enabledLocales()).includes(locale)) throw badRequest("Unknown language");
  return locale;
}

publicRouter.get(
  "/site",
  ah(async (req, res) => {
    const locale = await localeFrom(req.query.locale);
    const def = await defaultLocale();
    const [settings, menus, announcements, strings, langs, systemPages] = await Promise.all([
      getPublicSettings(locale, def),
      publicMenus(locale),
      activeAnnouncements(locale),
      stringBundle(locale),
      languages(),
      prisma.pageTranslation.findMany({ where: { locale, page: { deletedAt: null, systemKey: { not: null } } }, include: { page: true } }),
    ]);
    const now = new Date();
    const systemPaths = Object.fromEntries(
      systemPages.filter((t) => isLive(t, now)).map((t) => [t.page.systemKey!, localePath(locale, t.slug)]),
    );
    res.set("Cache-Control", "public, max-age=30, stale-while-revalidate=120");
    res.json({
      locale,
      defaultLocale: def,
      languages: langs.filter((l) => l.isEnabled).map((l) => ({ code: l.code, locale: l.locale, name: l.name })),
      settings,
      menus,
      announcements,
      strings,
      systemPaths,
    });
  }),
);

publicRouter.get(
  "/languages",
  ah(async (_req, res) => {
    const langs = await languages();
    res.json({ defaultLocale: await defaultLocale(), items: langs.filter((l) => l.isEnabled).map((l) => ({ code: l.code, locale: l.locale, name: l.name })) });
  }),
);

publicRouter.get(
  "/page",
  ah(async (req, res) => {
    const locale = await localeFrom(req.query.locale);
    const slug = z.string().max(200).default("").parse(req.query.slug ?? "");
    const page = await findLivePage(locale, slug);
    if (page) {
      res.set("Cache-Control", "public, max-age=30, stale-while-revalidate=120");
      res.json({ page });
      return;
    }
    // Not live here: tell the client which languages have it (never serve it under the wrong language).
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Page not found" }, availableIn: (await findOtherLanguageVersions(slug)).filter((v) => v.locale !== locale) });
  }),
);

/** Data for the XML sitemap and hreflang: every live page translation. */
publicRouter.get(
  "/sitemap",
  ah(async (_req, res) => {
    const locales = await enabledLocales();
    const pages = await prisma.page.findMany({ where: { deletedAt: null }, include: { translations: true } });
    const now = new Date();
    const entries = pages.flatMap((p) => {
      const live = p.translations.filter((t) => locales.includes(t.locale) && isLive(t, now));
      const robotsOk = (t: (typeof live)[number]) => !String((t.seo as { robots?: string } | null)?.robots ?? "").startsWith("noindex");
      return live.filter(robotsOk).map((t) => ({
        path: localePath(t.locale, t.slug),
        lastModified: t.updatedAt,
        alternates: live.map((o) => ({ locale: o.locale, path: localePath(o.locale, o.slug) })),
      }));
    });
    res.json({ entries: [...entries, ...(await productSitemapEntries()), ...(await blogSitemapEntries())] });
  }),
);

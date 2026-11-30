import { ROUTE_SEGMENTS, type RouteKey } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { isLive, localePath } from "../pages/service.js";
import { categoryPath, liveProductWhere } from "../catalogue/service.js";

export const MENU_KEYS = ["header", "utility", "footer_services", "footer_resources", "footer_company", "footer_legal"] as const;
export const ROUTE_KEYS = Object.keys(ROUTE_SEGMENTS) as RouteKey[];

export interface PublicMenuItem {
  id: string;
  label: string;
  href: string | null;
  external: boolean;
  children: PublicMenuItem[];
}

/** Resolves menus for one locale. Items whose target page is not live in that locale are hidden. */
export async function publicMenus(locale: string) {
  const now = new Date();
  const menus = await prisma.menu.findMany({
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
        include: { translations: { where: { locale } } },
      },
    },
  });
  const pageIds = menus.flatMap((m) => m.items.map((i) => i.pageId).filter(Boolean)) as string[];
  const pageTranslations = await prisma.pageTranslation.findMany({
    where: { pageId: { in: pageIds }, locale, page: { deletedAt: null } },
  });
  const pagePath = new Map(pageTranslations.filter((t) => isLive(t, now)).map((t) => [t.pageId, localePath(locale, t.slug)]));

  // Catalogue routes and category links are shown only when there is live content behind them.
  const live = liveProductWhere(locale, now);
  const [liveProducts, liveManuals, categories] = await Promise.all([
    prisma.product.count({ where: live }),
    prisma.productDocument.count({ where: { document: { type: "MANUAL", status: "PUBLISHED", visibility: "PUBLIC" }, product: live } }),
    prisma.category.findMany({ where: { isVisible: true }, include: { translations: { where: { locale } }, _count: { select: { products: { where: live } } } } }),
  ]);
  const categoryHref = new Map(categories.filter((c) => c.translations[0] && c._count.products > 0).map((c) => [c.id, categoryPath(locale, c.translations[0]!.slug)]));
  const features = ((await prisma.setting.findUnique({ where: { key: "features" } }))?.value ?? {}) as Record<string, boolean>;
  const blogOn = Boolean(features.blog);
  const liveArticles = blogOn ? await prisma.blogTranslation.count({ where: { locale, status: "PUBLISHED", post: { deletedAt: null } } }) : 0;
  const routeHasContent: Record<string, boolean> = { products: liveProducts > 0, manuals: liveManuals > 0, blog: liveArticles > 0 };

  const out: Record<string, PublicMenuItem[]> = {};
  for (const menu of menus) {
    const resolve = (parentId: string | null): PublicMenuItem[] =>
      menu.items
        .filter((i) => i.parentId === parentId && i.isVisible)
        .flatMap((i) => {
          const tr = i.translations[0];
          if (!tr || !tr.isVisible || !tr.label) return [];
          let href: string | null = null;
          if (i.linkType === "PAGE") href = i.pageId ? pagePath.get(i.pageId) ?? null : null;
          else if (i.linkType === "ROUTE" && i.routeKey && i.routeKey in ROUTE_SEGMENTS && routeHasContent[i.routeKey] !== false) {
            href = `/${locale}/${ROUTE_SEGMENTS[i.routeKey as RouteKey][locale as "nl" | "en"] ?? i.routeKey}`;
          } else if (i.linkType === "CATEGORY") href = i.categoryId ? categoryHref.get(i.categoryId) ?? null : null;
          else if (i.linkType === "EXTERNAL") href = tr.url ?? null;
          const children = resolve(i.id);
          // A group heading (no link) is kept only if it has visible children.
          if (!href && i.linkType !== "NONE") return [];
          if (!href && children.length === 0) return [];
          return [{ id: i.id, label: tr.label, href, external: i.linkType === "EXTERNAL", children }];
        });
    out[menu.key] = resolve(null);
  }
  return out;
}

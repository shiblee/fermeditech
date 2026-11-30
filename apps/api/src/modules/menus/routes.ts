import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, notFound } from "../../core/errors.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { enabledLocales } from "../languages/service.js";
import { ROUTE_KEYS } from "./service.js";

export const adminMenusRouter = Router();

adminMenusRouter.get(
  "/",
  requirePermission("menus.view"),
  ah(async (_req, res) => {
    const menus = await prisma.menu.findMany({
      orderBy: { key: "asc" },
      include: { items: { orderBy: { sortOrder: "asc" }, include: { translations: true } } },
    });
    const pages = await prisma.page.findMany({
      where: { deletedAt: null },
      include: { translations: { select: { locale: true, title: true, slug: true, status: true } } },
    });
    const categories = await prisma.category.findMany({ orderBy: { sortOrder: "asc" }, include: { translations: true } });
    res.json({
      locales: await enabledLocales(),
      categories: categories.map((c) => ({ id: c.id, translations: c.translations.map((t) => ({ locale: t.locale, name: t.name })) })),
      routeKeys: ROUTE_KEYS,
      pages: pages.map((p) => ({ id: p.id, systemKey: p.systemKey, translations: p.translations })),
      menus: menus.map((m) => ({
        key: m.key,
        name: m.name,
        items: m.items.map((i) => ({
          id: i.id,
          parentId: i.parentId,
          linkType: i.linkType,
          pageId: i.pageId,
          routeKey: i.routeKey,
          categoryId: i.categoryId,
          isVisible: i.isVisible,
          translations: Object.fromEntries(i.translations.map((t) => [t.locale, { label: t.label, url: t.url ?? "", isVisible: t.isVisible }])),
        })),
      })),
    });
  }),
);

const itemSchema: z.ZodType<MenuItemInput> = z.lazy(() =>
  z.object({
    linkType: z.enum(["PAGE", "ROUTE", "CATEGORY", "EXTERNAL", "NONE"]),
    categoryId: z.uuid().nullable().default(null),
    pageId: z.uuid().nullable().default(null),
    routeKey: z.string().nullable().default(null),
    isVisible: z.boolean().default(true),
    translations: z.record(
      z.string(),
      z.object({
        label: z.string().trim().max(60),
        url: z.string().trim().max(500).default(""),
        isVisible: z.boolean().default(true),
      }),
    ),
    children: z.array(itemSchema).max(30).default([]),
  }),
);

interface MenuItemInput {
  linkType: "PAGE" | "ROUTE" | "CATEGORY" | "EXTERNAL" | "NONE";
  categoryId: string | null;
  pageId: string | null;
  routeKey: string | null;
  isVisible: boolean;
  translations: Record<string, { label: string; url: string; isVisible: boolean }>;
  children: MenuItemInput[];
}

/** Replaces a menu's full tree in one transaction (keeps ordering = array order). */
adminMenusRouter.put(
  "/:key",
  requirePermission("menus.edit"),
  ah(async (req, res) => {
    const menu = await prisma.menu.findUnique({ where: { key: String(req.params.key) } });
    if (!menu) throw notFound("Menu");
    const items = z.array(itemSchema).max(30).parse(req.body.items);
    const locales = await enabledLocales(true);
    const pageIds = new Set((await prisma.page.findMany({ where: { deletedAt: null }, select: { id: true } })).map((p) => p.id));
    const categoryIds = new Set((await prisma.category.findMany({ select: { id: true } })).map((c) => c.id));

    const validate = (list: MenuItemInput[], depth: number) => {
      if (depth > 2) throw badRequest("Menus support at most 2 levels");
      for (const i of list) {
        if (i.linkType === "PAGE" && (!i.pageId || !pageIds.has(i.pageId))) throw badRequest("A menu item points to a page that does not exist");
        if (i.linkType === "ROUTE" && (!i.routeKey || !ROUTE_KEYS.includes(i.routeKey as never))) throw badRequest("Unknown route");
        if (i.linkType === "CATEGORY" && (!i.categoryId || !categoryIds.has(i.categoryId))) throw badRequest("A menu item points to a category that does not exist");
        for (const [locale, t] of Object.entries(i.translations)) {
          if (!locales.includes(locale)) throw badRequest(`Unknown language ${locale}`);
          if (i.linkType === "EXTERNAL" && t.label && !/^(https:\/\/|tel:|mailto:)/.test(t.url)) {
            throw badRequest(`External link "${t.label}" must start with https://, tel: or mailto:`);
          }
        }
        validate(i.children, depth + 1);
      }
    };
    validate(items, 1);

    await prisma.$transaction(async (tx) => {
      await tx.menuItem.deleteMany({ where: { menuId: menu.id } });
      const insert = async (list: MenuItemInput[], parentId: string | null) => {
        for (const [index, i] of list.entries()) {
          const created = await tx.menuItem.create({
            data: {
              menuId: menu.id,
              parentId,
              linkType: i.linkType,
              pageId: i.linkType === "PAGE" ? i.pageId : null,
              routeKey: i.linkType === "ROUTE" ? i.routeKey : null,
              categoryId: i.linkType === "CATEGORY" ? i.categoryId : null,
              isVisible: i.isVisible,
              sortOrder: index,
              translations: {
                create: Object.entries(i.translations)
                  .filter(([, t]) => t.label)
                  .map(([locale, t]) => ({ locale, label: t.label, url: i.linkType === "EXTERNAL" ? t.url : null, isVisible: t.isVisible })),
              },
            },
          });
          await insert(i.children, created.id);
        }
      };
      await insert(items, null);
    });
    await audit(req, "menu.update", "menu", menu.key, { items });
    res.json({ ok: true });
  }),
);

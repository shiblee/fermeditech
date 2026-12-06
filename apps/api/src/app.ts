import express, { Router } from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { prisma } from "./core/db.js";
import { env, isProd } from "./core/env.js";
import { ah, AppError, errorHandler } from "./core/errors.js";
import { csrfProtection, loadSession, requireAdmin, requireManufacturer } from "./core/session.js";
import { revalidateOnChange } from "./core/revalidate.js";
import { getObject, publicDir, publicUrl, storageContentType, storageDriver, verifySignedUrl } from "./core/storage.js";
import { authRouter } from "./modules/auth/routes.js";
import { publicRouter } from "./modules/public/routes.js";
import { adminSettingsRouter } from "./modules/settings/routes.js";
import { adminLanguagesRouter } from "./modules/languages/routes.js";
import { adminTranslationsRouter } from "./modules/translations/routes.js";
import { adminPagesRouter } from "./modules/pages/routes.js";
import { adminMenusRouter } from "./modules/menus/routes.js";
import { adminMediaRouter } from "./modules/media/routes.js";
import { adminAuditRouter, adminDashboardRouter } from "./modules/dashboard/routes.js";
import { adminProductsRouter } from "./modules/catalogue/products.routes.js";
import { adminAttributesRouter, adminCategoriesRouter, adminManufacturersRouter } from "./modules/catalogue/taxonomy.routes.js";
import { adminDocumentsRouter } from "./modules/catalogue/documents.routes.js";
import { adminInventoryRouter } from "./modules/catalogue/inventory.routes.js";
import { publicCatalogueRouter } from "./modules/catalogue/public.routes.js";
import { adminInquiriesRouter, publicInquiriesRouter } from "./modules/crm/routes.js";
import { manufacturerAreaRouter, publicPartnerLogosRouter } from "./modules/catalogue/manufacturers.js";
import { accountsRouter } from "./modules/auth/accounts.js";
import { adminEmailLogsRouter, adminEmailTemplatesRouter } from "./modules/email/routes.js";
import { publicServiceRouter } from "./modules/services/public.routes.js";
import { adminServiceRouter } from "./modules/services/admin.routes.js";
import { adminDestinationsRouter, adminHolidayRouter, publicHolidayRouter } from "./modules/holiday/routes.js";
import { adminReportsRouter } from "./modules/reports/routes.js";
import { adminRetentionRouter } from "./modules/retention/routes.js";
import { adminAssignmentsRouter } from "./modules/units/routes.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", isProd ? 1 : false);

  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], imgSrc: ["'self'"] } },
      crossOriginResourcePolicy: { policy: "same-site" },
      hsts: isProd,
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.get("/health", ah(async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok" });
  }));

  // Public media: random, non-guessable keys; long-lived cache. With S3 storage the files are on the CDN;
  // older /media/<key> addresses saved in content keep working through a permanent redirect.
  if (storageDriver === "s3") app.get("/media/:key", (req, res) => res.redirect(301, publicUrl(String(req.params.key).replace(/[^A-Za-z0-9_.-]/g, ""))));
  else app.use("/media", express.static(publicDir, { immutable: true, maxAge: "365d", index: false, dotfiles: "deny" }));

  const api = Router();
  api.use(loadSession, csrfProtection);
  api.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  api.use("/auth", authRouter);
  api.use("/auth", accountsRouter);
  api.use("/public", (req, res, next) => {
    res.removeHeader("Cache-Control");
    next();
  }, publicRouter);
  api.use("/public/catalogue", publicCatalogueRouter);
  api.use("/public/inquiries", publicInquiriesRouter);
  api.use("/public/partner-logos", publicPartnerLogosRouter);
  api.use("/public/service-requests", publicServiceRouter);
  api.use("/public/holiday", publicHolidayRouter);
  api.use("/manufacturer", requireManufacturer, manufacturerAreaRouter);

  // Private files: short-lived signed URLs only.
  api.get("/files/:key", ah(async (req, res) => {
    const key = verifySignedUrl(String(req.params.key), String(req.query.exp ?? ""), String(req.query.sig ?? ""));
    if (!key) throw new AppError(403, "LINK_EXPIRED", "This download link is invalid or has expired");
    const data = await getObject("PRIVATE", key);
    if (!data) throw new AppError(404, "NOT_FOUND", "File not found");
    res.set({ "Cache-Control": "private, no-store", "Content-Type": storageContentType(key), "X-Content-Type-Options": "nosniff" });
    // nosemgrep: direct-response-write -- a stored file sent as-is; types are limited to PDF/images/JSON, with nosniff and the API's default-src 'none' CSP
    res.send(data);
  }));

  const admin = Router();
  admin.use(requireAdmin);
  admin.use(revalidateOnChange);
  admin.use((_req, res, next) => {
    res.set("X-Robots-Tag", "noindex, nofollow");
    next();
  });
  admin.use("/dashboard", adminDashboardRouter);
  admin.use("/settings", adminSettingsRouter);
  admin.use("/languages", adminLanguagesRouter);
  admin.use("/translations", adminTranslationsRouter);
  admin.use("/pages", adminPagesRouter);
  admin.use("/menus", adminMenusRouter);
  admin.use("/media", adminMediaRouter);
  admin.use("/audit-logs", adminAuditRouter);
  admin.use("/products", adminProductsRouter);
  admin.use("/categories", adminCategoriesRouter);
  admin.use("/manufacturers", adminManufacturersRouter);
  admin.use("/assignments", adminAssignmentsRouter);
  admin.use("/attributes", adminAttributesRouter);
  admin.use("/documents", adminDocumentsRouter);
  admin.use("/inventory", adminInventoryRouter);
  admin.use("/inquiries", adminInquiriesRouter);
  admin.use("/email-logs", adminEmailLogsRouter);
  admin.use("/email-templates", adminEmailTemplatesRouter);
  admin.use("/service-requests", adminServiceRouter);
  admin.use("/holiday", adminHolidayRouter);
  admin.use("/destinations", adminDestinationsRouter);
  admin.use("/reports", adminReportsRouter);
  admin.use("/retention", adminRetentionRouter);
  api.use("/admin", admin);

  api.use((_req, _res, next) => next(new AppError(404, "NOT_FOUND", "Endpoint not found")));
  app.use("/api", api);
  app.use(errorHandler);

  if (!isProd) console.log(`[api] accepting state-changing requests from ${env.WEB_ORIGIN}`);
  return app;
}

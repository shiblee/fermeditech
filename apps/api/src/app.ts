import express, { Router } from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { prisma } from "./core/db.js";
import { env, isProd } from "./core/env.js";
import { ah, AppError, errorHandler } from "./core/errors.js";
import { csrfProtection, loadSession, requireCustomer, requireManufacturer, requireStaff } from "./core/session.js";
import { revalidateOnChange } from "./core/revalidate.js";
import { getObject, publicDir, publicUrl, storageContentType, storageDriver, verifySignedUrl } from "./core/storage.js";
import { authRouter } from "./modules/auth/routes.js";
import { publicRouter } from "./modules/public/routes.js";
import { adminSettingsRouter } from "./modules/settings/routes.js";
import { adminLanguagesRouter } from "./modules/languages/routes.js";
import { adminTranslationsRouter } from "./modules/translations/routes.js";
import { adminPagesRouter } from "./modules/pages/routes.js";
import { adminMenusRouter } from "./modules/menus/routes.js";
import { adminAnnouncementsRouter } from "./modules/announcements/routes.js";
import { adminMediaRouter } from "./modules/media/routes.js";
import { adminRolesRouter, adminUsersRouter } from "./modules/users/routes.js";
import { adminAuditRouter, adminDashboardRouter } from "./modules/dashboard/routes.js";
import { adminProductsRouter } from "./modules/catalogue/products.routes.js";
import { adminAttributesRouter, adminCategoriesRouter, adminManufacturersRouter } from "./modules/catalogue/taxonomy.routes.js";
import { adminDocumentsRouter } from "./modules/catalogue/documents.routes.js";
import { adminInventoryRouter } from "./modules/catalogue/inventory.routes.js";
import { publicCatalogueRouter } from "./modules/catalogue/public.routes.js";
import { adminInquiriesRouter, publicInquiriesRouter } from "./modules/crm/routes.js";
import { adminPartnersRouter, publicPartnersRouter } from "./modules/partners/routes.js";
import { accountsRouter } from "./modules/portal/accounts.js";
import { portalRouter } from "./modules/portal/routes.js";
import { adminDevicesRouter } from "./modules/devices/admin.routes.js";
import { publicDevicesRouter } from "./modules/devices/public.routes.js";
import { adminCustomersRouter, adminOrganizationsRouter } from "./modules/customers/admin.routes.js";
import { adminEmailLogsRouter, adminEmailTemplatesRouter } from "./modules/email/routes.js";
import { publicServiceRouter } from "./modules/services/public.routes.js";
import { portalServiceRouter } from "./modules/services/portal.routes.js";
import { adminServiceRouter, adminTechniciansRouter } from "./modules/services/admin.routes.js";
import { adminQuotationsRouter, portalQuotationsRouter, publicQuotationsRouter } from "./modules/quotations/routes.js";
import { adminRentalsRouter, portalRentalsRouter, publicRentalsRouter } from "./modules/rentals/routes.js";
import { adminDestinationsRouter, adminHolidayRouter, portalHolidayRouter, publicHolidayRouter } from "./modules/holiday/routes.js";
import { adminTrainingRouter, portalTrainingRouter, publicTrainingRouter } from "./modules/training/routes.js";
import { adminBlogRouter, publicBlogRouter } from "./modules/blog/routes.js";
import { adminRedirectsRouter, publicRedirectsRouter } from "./modules/redirects/routes.js";
import { adminReportsRouter, publicAnalyticsRouter } from "./modules/analytics/routes.js";
import { adminPrivacyRouter, portalPrivacyRouter, publicPrivacyRouter } from "./modules/privacy/routes.js";
import { adminRetentionRouter } from "./modules/retention/routes.js";
import { adminAssignmentsRouter, adminManufacturerAccountsRouter, manufacturerPortalRouter } from "./modules/units/routes.js";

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
  api.use("/public/partners", publicPartnersRouter);
  api.use("/public/devices", publicDevicesRouter);
  api.use("/public/service-requests", publicServiceRouter);
  api.use("/portal/service-requests", requireCustomer, portalServiceRouter);
  api.use("/portal/quotations", requireCustomer, portalQuotationsRouter);
  api.use("/public/quotations", publicQuotationsRouter);
  api.use("/public/rentals", publicRentalsRouter);
  api.use("/portal/rentals", requireCustomer, portalRentalsRouter);
  api.use("/public/holiday", publicHolidayRouter);
  api.use("/portal/holiday", requireCustomer, portalHolidayRouter);
  api.use("/public/training", publicTrainingRouter);
  api.use("/public/blog", publicBlogRouter);
  api.use("/public/redirects", publicRedirectsRouter);
  api.use("/public/analytics", publicAnalyticsRouter);
  api.use("/public/privacy-requests", publicPrivacyRouter);
  api.use("/portal/privacy", requireCustomer, portalPrivacyRouter);
  api.use("/portal/training", requireCustomer, portalTrainingRouter);
  api.use("/manufacturer", requireManufacturer, (_req, res, next) => {
    res.set("X-Robots-Tag", "noindex, nofollow");
    next();
  }, manufacturerPortalRouter);
  api.use("/portal", requireCustomer, (_req, res, next) => {
    res.set("X-Robots-Tag", "noindex, nofollow");
    next();
  }, portalRouter);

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
  admin.use(requireStaff);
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
  admin.use("/announcements", adminAnnouncementsRouter);
  admin.use("/media", adminMediaRouter);
  admin.use("/users", adminUsersRouter);
  admin.use("/roles", adminRolesRouter);
  admin.use("/audit-logs", adminAuditRouter);
  admin.use("/products", adminProductsRouter);
  admin.use("/categories", adminCategoriesRouter);
  admin.use("/manufacturers", adminManufacturersRouter);
  admin.use("/manufacturers", adminManufacturerAccountsRouter);
  admin.use("/assignments", adminAssignmentsRouter);
  admin.use("/attributes", adminAttributesRouter);
  admin.use("/documents", adminDocumentsRouter);
  admin.use("/inventory", adminInventoryRouter);
  admin.use("/inquiries", adminInquiriesRouter);
  admin.use("/partners", adminPartnersRouter);
  admin.use("/devices", adminDevicesRouter);
  admin.use("/customers", adminCustomersRouter);
  admin.use("/organizations", adminOrganizationsRouter);
  admin.use("/email-logs", adminEmailLogsRouter);
  admin.use("/email-templates", adminEmailTemplatesRouter);
  admin.use("/service-requests", adminServiceRouter);
  admin.use("/technicians", adminTechniciansRouter);
  admin.use("/quotations", adminQuotationsRouter);
  admin.use("/rentals", adminRentalsRouter);
  admin.use("/holiday", adminHolidayRouter);
  admin.use("/destinations", adminDestinationsRouter);
  admin.use("/training", adminTrainingRouter);
  admin.use("/blog", adminBlogRouter);
  admin.use("/redirects", adminRedirectsRouter);
  admin.use("/reports", adminReportsRouter);
  admin.use("/privacy", adminPrivacyRouter);
  admin.use("/retention", adminRetentionRouter);
  api.use("/admin", admin);

  api.use((_req, _res, next) => next(new AppError(404, "NOT_FOUND", "Endpoint not found")));
  app.use("/api", api);
  app.use(errorHandler);

  if (!isProd) console.log(`[api] accepting state-changing requests from ${env.WEB_ORIGIN}`);
  return app;
}

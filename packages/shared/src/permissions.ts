// Single source of truth for permission keys. There is one admin account type: every admin has every
// permission (ALL_PERMISSIONS). The keys still label each admin endpoint, for the audit trail and tests.

export const ACTIONS = [
  "view", "create", "edit", "delete", "archive", "restore", "publish",
  "approve", "assign", "transition", "export", "import", "manage",
] as const;
export type Action = (typeof ACTIONS)[number];

export const MODULES = [
  "dashboard", "pages", "menus", "homepage", "banners", "faqs", "testimonials",
  "products", "categories", "manufacturers", "attributes", "inventory",
  "service_requests", "breakdowns", "technicians",
  "holiday", "destinations", "training",
  "inquiries", "documents", "media", "email_templates", "email_logs",
  "translations", "languages", "seo", "reports",
  "audit_logs", "settings", "integrations", "privacy", "system",
] as const;
export type Module = (typeof MODULES)[number];

export type PermissionKey = `${Module}.${Action}`;

export const ALL_PERMISSIONS: PermissionKey[] = MODULES.flatMap((m) =>
  ACTIONS.map((a) => `${m}.${a}` as PermissionKey),
);

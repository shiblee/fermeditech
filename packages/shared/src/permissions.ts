// Single source of truth for permission keys and the initial role seed.
// Mirrors docs/04-roles-permissions.md. Roles are editable in the DB after seeding.

export const ACTIONS = [
  "view", "create", "edit", "delete", "archive", "restore", "publish",
  "approve", "assign", "transition", "export", "import", "manage",
] as const;
export type Action = (typeof ACTIONS)[number];

export const MODULES = [
  "dashboard", "pages", "menus", "homepage", "banners", "faqs", "testimonials", "partners",
  "announcements", "products", "categories", "manufacturers", "attributes", "inventory",
  "devices", "device_registrations", "service_requests", "breakdowns", "technicians",
  "quotations", "sales", "rentals", "holiday", "destinations", "training", "customers",
  "organizations", "inquiries", "blog", "documents", "media", "email_templates", "email_logs",
  "translations", "languages", "seo", "redirects", "analytics", "reports", "users", "roles",
  "audit_logs", "settings", "integrations", "privacy", "system",
] as const;
export type Module = (typeof MODULES)[number];

export type PermissionKey = `${Module}.${Action}`;

export const ALL_PERMISSIONS: PermissionKey[] = MODULES.flatMap((m) =>
  ACTIONS.map((a) => `${m}.${a}` as PermissionKey),
);

const FULL: readonly Action[] = ACTIONS;
const E: readonly Action[] = ["view", "create", "edit"];
const V: readonly Action[] = ["view"];
const T: readonly Action[] = ["view", "edit", "transition"];
const VA: readonly Action[] = ["view", "approve"];

type Grants = Partial<Record<Module, readonly Action[]>>;

const g = (modules: readonly Module[], actions: readonly Action[]): Grants =>
  Object.fromEntries(modules.map((m) => [m, actions]));

const WEBSITE: Module[] = ["pages", "menus", "homepage", "banners", "faqs", "announcements"];
const SOCIAL: Module[] = ["testimonials", "partners"];
const CATALOGUE: Module[] = ["products", "categories", "manufacturers", "attributes"];
const SERVICE: Module[] = ["service_requests", "breakdowns"];
const DEVICES: Module[] = ["devices", "device_registrations"];
const CUSTOMERS: Module[] = ["customers", "organizations"];

export interface RoleSeed {
  key: string;
  name: string;
  description: string;
  type: "STAFF" | "CUSTOMER";
  requiresMfa: boolean;
  grants: Grants | "ALL";
}

export const ROLE_SEEDS: RoleSeed[] = [
  { key: "super_admin", name: "Super Administrator", description: "Full access including security settings", type: "STAFF", requiresMfa: true, grants: "ALL" },
  {
    key: "website_admin", name: "Website Administrator", description: "Website content, SEO, translations and non-security settings", type: "STAFF", requiresMfa: true,
    grants: { ...g([...WEBSITE, ...SOCIAL, "blog", "documents", "media", "email_templates", "translations", "languages", "seo", "redirects"], FULL), ...g([...CATALOGUE, "inquiries", "email_logs", "analytics", "reports", "users", "roles"], V), settings: ["view", "edit"], dashboard: V },
  },
  {
    key: "content_editor", name: "Content Editor", description: "Creates and edits website content", type: "STAFF", requiresMfa: true,
    grants: { ...g([...WEBSITE, ...SOCIAL, "blog", "documents", "media", "email_templates", "translations", "seo"], E), ...g(CATALOGUE, V), dashboard: V },
  },
  {
    key: "translator", name: "Translator", description: "Edits translatable fields only", type: "STAFF", requiresMfa: true,
    grants: { ...g([...WEBSITE, ...SOCIAL, "blog", ...CATALOGUE, "email_templates", "translations"], ["view", "edit"]), ...g(["documents", "media"], V), dashboard: V },
  },
  {
    key: "medical_reviewer", name: "Medical Content Reviewer", description: "Approves medical, safety, legal and regulatory content", type: "STAFF", requiresMfa: true,
    grants: { ...g([...WEBSITE, "blog", ...CATALOGUE], VA), ...g(["documents", "media"], V), dashboard: V },
  },
  {
    key: "product_manager", name: "Product Manager", description: "Manages the catalogue", type: "STAFF", requiresMfa: true,
    grants: { ...g(CATALOGUE, FULL), ...g(["documents", "media"], E), ...g(["inventory", "quotations", "inquiries", "analytics", "reports"], V), dashboard: V },
  },
  {
    key: "inventory_manager", name: "Inventory Manager", description: "Manages warehouses and physical units", type: "STAFF", requiresMfa: true,
    grants: { inventory: FULL, ...g([...CATALOGUE, ...DEVICES, "rentals", "analytics", "reports"], V), dashboard: V },
  },
  {
    key: "service_manager", name: "Service Manager", description: "Runs maintenance, repair and breakdown operations", type: "STAFF", requiresMfa: true,
    grants: { ...g([...SERVICE, ...DEVICES, "technicians"], FULL), ...g(["quotations", "inquiries"], E), ...g([...CATALOGUE, "inventory", ...CUSTOMERS, "documents", "media", "email_logs", "analytics", "reports"], V), dashboard: V },
  },
  {
    key: "service_technician", name: "Service Technician", description: "Works on assigned service requests and devices", type: "STAFF", requiresMfa: true,
    grants: { ...g([...SERVICE, ...DEVICES], T), ...g([...CATALOGUE, "inventory", ...CUSTOMERS, "documents", "media"], V), dashboard: V },
  },
  {
    key: "rental_manager", name: "Rental Manager", description: "Manages rental bookings and returns", type: "STAFF", requiresMfa: true,
    grants: { rentals: FULL, inventory: E, ...g(["quotations", "inquiries"], E), ...g([...CATALOGUE, ...DEVICES, "holiday", ...CUSTOMERS, "analytics", "reports"], V), dashboard: V },
  },
  {
    key: "holiday_coordinator", name: "Holiday Delivery Coordinator", description: "Coordinates holiday oxygen requests", type: "STAFF", requiresMfa: true,
    grants: { ...g(["holiday", "destinations"], FULL), inventory: E, ...g(["quotations", "inquiries"], E), ...g([...CATALOGUE, ...DEVICES, "rentals", ...CUSTOMERS, "documents", "media", "analytics", "reports"], V), dashboard: V },
  },
  {
    key: "training_coordinator", name: "Training Coordinator", description: "Manages training courses and bookings", type: "STAFF", requiresMfa: true,
    grants: { training: FULL, ...g(["quotations", "inquiries", "documents", "media"], E), ...g([...CUSTOMERS, "analytics", "reports"], V), dashboard: V },
  },
  {
    key: "support_executive", name: "Customer Support Executive", description: "Handles inquiries and customer records", type: "STAFF", requiresMfa: true,
    grants: { inquiries: FULL, ...g([...DEVICES, ...SERVICE, ...CUSTOMERS, "privacy"], E), ...g([...CATALOGUE, "quotations", "rentals", "holiday", "training", "documents", "media", "email_logs", "analytics", "reports"], V), dashboard: V },
  },
  {
    key: "sales_executive", name: "Sales Executive", description: "Handles sales inquiries and quotations", type: "STAFF", requiresMfa: true,
    grants: { ...g(["quotations", "sales", "inquiries"], FULL), ...g(CUSTOMERS, E), ...g([...CATALOGUE, "inventory", "rentals", "analytics", "reports"], V), dashboard: V },
  },
  {
    key: "auditor", name: "Read-only Auditor", description: "Read-only access to every module", type: "STAFF", requiresMfa: true,
    grants: Object.fromEntries(MODULES.map((m) => [m, V])) as Grants,
  },
  { key: "org_admin", name: "Organization Administrator", description: "Portal: manages an organization", type: "CUSTOMER", requiresMfa: false, grants: {} },
  { key: "org_staff", name: "Organization Staff", description: "Portal: organization staff member", type: "CUSTOMER", requiresMfa: false, grants: {} },
  { key: "customer", name: "Individual Customer", description: "Portal: individual customer", type: "CUSTOMER", requiresMfa: false, grants: {} },
];

export function permissionsForRole(role: RoleSeed): PermissionKey[] {
  if (role.grants === "ALL") return ALL_PERMISSIONS;
  return Object.entries(role.grants).flatMap(([m, actions]) =>
    (actions ?? []).map((a) => `${m}.${a}` as PermissionKey),
  );
}

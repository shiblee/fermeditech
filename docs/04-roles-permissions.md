# 04 — Roles & Permissions

> **Current model (December 2026): one admin account type, no staff roles.** Every admin panel account has the
> user type `ADMIN` and full access to every module. The staff job roles below (Super Administrator, Content
> Editor, Service Technician, …), the Roles & permissions page and role assignment were removed
> (migration `20261205120000_single_admin_type`). Permission keys (`<module>.<action>`) still label every admin
> endpoint and are checked by the permission-matrix test; an admin simply holds all of them. There are no customer
> accounts or portal roles any more (D48); the role tables were dropped. Manufacturer accounts (D50, `type = MANUFACTURER`)
> hold no admin permissions: they only reach `/api/manufacturer/*` and their own password change. Sections 2 onwards are kept for history.

Permissions have the form `<module>.<action>`. Roles are DB records (`roles`, `role_permissions`), so a Super Administrator can edit them in the admin panel. The table below is the **initial seed**. The seed file and the API share one definition in `packages/shared/permissions.ts`.

## 1. Actions

`view` · `create` · `edit` · `delete` (soft) · `archive` · `restore` · `publish` · `approve` · `assign` · `transition` (workflow) · `export` · `import` · `manage` (configuration)

## 2. Modules

`dashboard` · `pages` · `menus` · `homepage` · `banners` · `faqs` · `testimonials` · `partners` · `announcements` · `products` · `categories` · `manufacturers` · `attributes` · `inventory` · `devices` · `device_registrations` · `service_requests` · `breakdowns` · `technicians` · `quotations` · `sales` · `rentals` · `holiday` · `destinations` · `training` · `customers` · `organizations` · `inquiries` · `blog` · `documents` · `media` · `email_templates` · `email_logs` · `translations` · `languages` · `seo` · `redirects` · `analytics` · `reports` · `users` · `roles` · `audit_logs` · `settings` · `integrations` · `privacy` · `system`

## 3. Staff role matrix

Legend: **●** full access to the module (all actions) · **E** view + create + edit · **V** view · **T** view + transition (+ edit fields of own assignments) · blank = no access

| Module group | Super Admin | Website Admin | Content Editor | Translator | Medical Reviewer | Product Mgr | Inventory Mgr | Service Mgr | Technician | Rental Mgr | Holiday Coord. | Training Coord. | Support Exec. | Sales Exec. | Auditor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Pages, menus, homepage, banners, FAQs, announcements | ● | ● | E | E¹ | V+approve² | | | | | | | | | | V |
| Testimonials, partners | ● | ● | E | E¹ | | | | | | | | | | | V |
| Blog / news | ● | ● | E | E¹ | V+approve² | | | | | | | | | | V |
| Products, categories, manufacturers, attributes | ● | V | V | E¹ | V+approve² | ● | V | V | V | V | V | | V | V | V |
| Inventory, warehouses | ● | | | | | V | ● | V | V | E | E | | | V | V |
| Devices & registrations | ● | | | | | | V | ● | T³ | V | V | | E | | V |
| Service requests, breakdowns | ● | | | | | | | ● | T³ | | | | E | | V |
| Technicians | ● | | | | | | | ● | | | | | | | V |
| Quotations, sales | ● | | | | | V | | E | | E | E | E | V | ● | V |
| Rentals | ● | | | | | | V | | | ● | V | | V | V | V |
| Holiday requests, destinations | ● | | | | | | | | | V | ● | | V | | V |
| Training | ● | | | | | | | | | | | ● | V | | V |
| Customers, organizations | ● | | | | | | | V | V³ | V | V | V | E | E | V |
| Inquiries (CRM) | ● | V | | | | V | | E | | E | E | E | ● | ● | V |
| Documents, media | ● | ● | E | V | V | E | | V | V | | V | E | V | | V |
| Email templates | ● | ● | E | E¹ | | | | | | | | | | | V |
| Email logs | ● | V | | | | | | V | | | | | V | | V |
| Translations, languages | ● | ● | E | E | | | | | | | | | | | V |
| SEO, redirects | ● | ● | E | | | | | | | | | | | | V |
| Analytics, reports | ● | V | | | | V | V | V | | V | V | V | V | V | V |
| Users, roles, settings, integrations, system | ● | V⁴ | | | | | | | | | | | | | V |
| Audit logs | ● | | | | | | | | | | | | | | V |
| Privacy requests | ● | | | | | | | | | | | | E⁵ | | V |

1. Translators can edit translatable fields only. The API rejects changes to language-neutral fields (prices, serials, flags) for this role.
2. Content tagged *medical*, *safety*, *legal* or *regulatory* cannot reach PUBLISHED without `approve` by a Medical Content Reviewer (spec §19.6, §22). Enforced in the publish service.
3. Technicians see only service requests and devices **assigned to them** (object-level policy).
4. Website Admin can view settings and edit non-security groups (general, business). Mail credentials, integrations and roles are Super Admin only.
5. Privacy requests: Support handles intake. Erasure execution requires Super Admin.

Every privileged staff role has `requires_mfa = true`. A session without a passed TOTP challenge gets `403 MFA_REQUIRED` on every `/admin` API route.

## 4. Customer roles (portal)

| Capability | Individual Customer | Organization Staff | Organization Admin |
|---|---|---|---|
| View own devices / requests / documents | ✔ own | ✔ assigned locations/departments | ✔ whole organization |
| Register device | ✔ | ✔ | ✔ (+ bulk CSV) |
| Request service / rental / holiday / training / quote | ✔ | ✔ | ✔ |
| Manage organization users, locations, departments | | | ✔ |
| Organization service reports | | | ✔ |

**Isolation rule:** every portal query is scoped by `customer_id` (individual) or by `organization_id` plus location/department membership (organization). The scope is applied in the repository layer, so no handler can forget it. Automated tests attempt cross-tenant reads for every portal endpoint (see 08-testing).

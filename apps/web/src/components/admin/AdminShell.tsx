"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, type Me } from "@/lib/admin-api";
import { Icon } from "../Icon";
import { Wordmark } from "../site/Brand";
import { SkeletonRows, ToastProvider } from "./ui";

const MeCtx = createContext<Me | null>(null);
export const useMe = () => useContext(MeCtx)!;
export const useCan = () => {
  const me = useMe();
  return (permission: string) => me.permissions.includes(permission);
};

// Only modules that are built are listed; later phases add theirs (no dead links).
const NAV: { group: string; items: { href: string; label: string; icon: string; perm: string }[] }[] = [
  { group: "", items: [
    { href: "/admin", label: "Dashboard", icon: "pulse", perm: "dashboard.view" },
    { href: "/admin/reports", label: "Reports", icon: "pulse", perm: "reports.view" },
  ] },
  {
    group: "Website",
    items: [
      { href: "/admin/pages", label: "Pages & homepage", icon: "book", perm: "pages.view" },
      { href: "/admin/menus", label: "Navigation menus", icon: "menu", perm: "menus.view" },
      { href: "/admin/blog", label: "Knowledge centre", icon: "book", perm: "blog.view" },
      { href: "/admin/announcements", label: "Announcements", icon: "alert", perm: "announcements.view" },
      { href: "/admin/partners", label: "Partner logos", icon: "award", perm: "partners.view" },
      { href: "/admin/media", label: "Media library", icon: "clipboard", perm: "media.view" },
      { href: "/admin/redirects", label: "Redirects", icon: "arrowRight", perm: "redirects.view" },
    ],
  },
  {
    group: "Service",
    items: [
      { href: "/admin/service", label: "Service & breakdowns", icon: "wrench", perm: "service_requests.view" },
      { href: "/admin/technicians", label: "Technicians", icon: "users", perm: "technicians.view" },
      { href: "/admin/holiday", label: "Holiday oxygen", icon: "plane", perm: "holiday.view" },
      { href: "/admin/training", label: "Training", icon: "graduation", perm: "training.view" },
    ],
  },
  {
    group: "Sales",
    items: [
      { href: "/admin/quotations", label: "Quotations", icon: "clipboard", perm: "quotations.view" },
      { href: "/admin/rentals", label: "Rentals", icon: "truck", perm: "rentals.view" },
    ],
  },
  {
    group: "Customers",
    items: [
      { href: "/admin/inquiries", label: "Inquiries", icon: "mail", perm: "inquiries.view" },
      { href: "/admin/customers", label: "Customers", icon: "users", perm: "customers.view" },
      { href: "/admin/organizations", label: "Organizations", icon: "building", perm: "organizations.view" },
      { href: "/admin/devices", label: "Customer devices", icon: "device", perm: "devices.view" },
    ],
  },
  {
    group: "Products",
    items: [
      { href: "/admin/products", label: "Products", icon: "cart", perm: "products.view" },
      { href: "/admin/categories", label: "Categories", icon: "menu", perm: "categories.view" },
      { href: "/admin/manufacturers", label: "Manufacturers", icon: "award", perm: "manufacturers.view" },
      { href: "/admin/attributes", label: "Specifications", icon: "clipboard", perm: "attributes.view" },
      { href: "/admin/documents", label: "Document library", icon: "book", perm: "documents.view" },
      { href: "/admin/inventory", label: "Inventory", icon: "truck", perm: "inventory.view" },
      { href: "/admin/assignments", label: "Assignments & history", icon: "pulse", perm: "inventory.view" },
    ],
  },
  {
    group: "Localization",
    items: [
      { href: "/admin/translations", label: "Translations", icon: "globe", perm: "translations.view" },
      { href: "/admin/languages", label: "Languages", icon: "globe", perm: "languages.view" },
    ],
  },
  {
    group: "Administration",
    items: [
      { href: "/admin/settings", label: "Settings", icon: "wrench", perm: "settings.view" },
      { href: "/admin/users", label: "Admin users", icon: "users", perm: "users.view" },
      { href: "/admin/roles", label: "Roles & permissions", icon: "shield", perm: "roles.view" },
      { href: "/admin/privacy", label: "Privacy requests", icon: "shield", perm: "privacy.view" },
      { href: "/admin/retention", label: "Data retention", icon: "clock", perm: "privacy.view" },
      { href: "/admin/email-templates", label: "E-mail templates", icon: "mail", perm: "email_templates.view" },
      { href: "/admin/email-logs", label: "E-mail log", icon: "mail", perm: "email_logs.view" },
      { href: "/admin/audit", label: "Audit log", icon: "clock", perm: "audit_logs.view" },
    ],
  },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    api<Me>("/auth/me").then((m) => {
      if (!m.user || m.user.type !== "STAFF" || (m.mfa.required && !m.mfa.passed)) {
        router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
      } else setMe(m);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => setMobileOpen(false), [pathname]);

  if (!me) return <div className="content"><SkeletonRows rows={6} /></div>;

  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));
  const logout = async () => {
    await api("/auth/logout", { method: "POST" });
    router.replace("/admin/login");
  };
  const initials = `${me.user!.firstName[0] ?? ""}${me.user!.lastName[0] ?? ""}`.toUpperCase();

  return (
    <MeCtx.Provider value={me}>
      <ToastProvider>
        <div className="shell" data-collapsed={collapsed} data-mobile-open={mobileOpen}>
          <aside className="sidebar" aria-label="Admin navigation">
            <a href="/admin" className="brand">
              <Wordmark />
              <span className="wordmark-mini" aria-hidden="true"><span className="wm-blue">F</span></span>
              <span className="visually-hidden">Fermeditech admin</span>
            </a>
            <nav>
              {NAV.map((g) => {
                const items = g.items.filter((i) => me.permissions.includes(i.perm));
                if (!items.length) return null;
                return (
                  <div key={g.group || "main"}>
                    {g.group ? <div className="group-label">{g.group}</div> : null}
                    <ul>
                      {items.map((i) => (
                        <li key={i.href}>
                          <a className="nav" href={i.href} aria-current={isActive(i.href) ? "page" : undefined} title={collapsed ? i.label : undefined}>
                            <Icon name={i.icon} />
                            <span className="label">{i.label}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </nav>
            <div className="bottom">
              <a className="nav" href="/nl" target="_blank" rel="noopener">
                <Icon name="globe" />
                <span className="label">View website</span>
              </a>
            </div>
          </aside>
          <div>
            <header className="topbar">
              <button type="button" className="btn btn-ghost btn-icon" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => (window.innerWidth <= 900 ? setMobileOpen((o) => !o) : setCollapsed((c) => !c))}>
                <Icon name="menu" />
              </button>
              <div className="spacer" />
              <div className="user-chip">
                <span className="avatar" aria-hidden="true">{initials}</span>
                <span>
                  <strong>{me.user!.firstName} {me.user!.lastName}</strong>
                  <br />
                  <span className="muted small">{me.roles.join(", ")}</span>
                </span>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={logout}>Sign out</button>
            </header>
            <main className="content" id="main">{children}</main>
            <footer className="admin-copyright">© {new Date().getFullYear()} Fermeditech B.V. All rights reserved.</footer>
          </div>
        </div>
      </ToastProvider>
    </MeCtx.Provider>
  );
}

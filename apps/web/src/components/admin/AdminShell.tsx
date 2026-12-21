"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, type Me } from "@/lib/admin-api";
import { nameInitials } from "@/lib/format";
import { Icon } from "../Icon";
import { Wordmark } from "../site/Brand";
import { ConfirmProvider, SignOutButton, SkeletonRows, ToastProvider } from "./ui";

const MeCtx = createContext<Me | null>(null);
export const useMe = () => useContext(MeCtx)!;
export const useCan = () => {
  const me = useMe();
  return (permission: string) => me.permissions.includes(permission);
};

type NavItem = { href: string; label: string; icon: string; perm: string; also?: string[] };

// Administration pages open from the account menu in the top bar, not from the sidebar.
const ADMIN_MENU: NavItem[] = [
  { href: "/admin/settings", label: "Settings", icon: "wrench", perm: "settings.view" },
  { href: "/admin/retention", label: "Data retention", icon: "clock", perm: "privacy.view" },
  { href: "/admin/email-templates", label: "E-mail templates", icon: "mail", perm: "email_templates.view" },
  { href: "/admin/email-logs", label: "E-mail log", icon: "mail", perm: "email_logs.view" },
  { href: "/admin/audit", label: "Audit log", icon: "clock", perm: "audit_logs.view" },
];

// Only modules that are built are listed; later phases add theirs (no dead links).
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "", items: [
    { href: "/admin", label: "Dashboard", icon: "pulse", perm: "dashboard.view" },
  ] },
  {
    group: "Products",
    items: [
      { href: "/admin/products", label: "Products", icon: "cart", perm: "products.view" },
      { href: "/admin/categories", label: "Categories", icon: "menu", perm: "categories.view" },
      { href: "/admin/manufacturers", label: "Manufacturers", icon: "award", perm: "manufacturers.view" },
      { href: "/admin/attributes", label: "Specifications", icon: "clipboard", perm: "attributes.view" },
      { href: "/admin/documents", label: "Product manuals", icon: "book", perm: "documents.view" },
      { href: "/admin/certificates", label: "Certificates", icon: "award", perm: "documents.view" },
    ],
  },
  {
    group: "Service",
    items: [
      { href: "/admin/service", label: "Maintenance and repair", icon: "wrench", perm: "service_requests.view" },
      { href: "/admin/holiday", label: "Holiday oxygen", icon: "plane", perm: "holiday.view" },
      { href: "/admin/breakdowns", label: "Breakdowns", icon: "alert", perm: "breakdowns.view" },
      { href: "/admin/advice", label: "Tailored advice", icon: "lightbulb", perm: "inquiries.view" },
      { href: "/admin/companies", label: "Companies", icon: "building", perm: "service_requests.view" },
      { href: "/admin/customers", label: "Customers", icon: "users", perm: "service_requests.view", also: ["/admin/customer-accounts", "/admin/customer-requests"] },
      { href: "/admin/jobs", label: "Jobs", icon: "clipboard", perm: "service_requests.view" },
    ],
  },
  {
    group: "Inquiries",
    items: [
      { href: "/admin/inquiries", label: "Contact", icon: "mail", perm: "inquiries.view" },
    ],
  },
  {
    group: "Localization",
    items: [
      { href: "/admin/translations", label: "Translations", icon: "globe", perm: "translations.view" },
      { href: "/admin/languages", label: "Languages", icon: "globe", perm: "languages.view" },
    ],
  },
];

function AccountMenu({ me, initials, isActive }: { me: Me; initials: string; isActive: (href: string) => boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const items = ADMIN_MENU.filter((i) => me.permissions.includes(i.perm));

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const chip = (
    <>
      <span className="avatar" aria-hidden="true">{initials}</span>
      <span>
        <strong>{me.user!.name}</strong>
        <br />
        <span className="muted small">Super admin</span>
      </span>
    </>
  );
  if (!items.length) return <div className="user-chip">{chip}</div>;
  return (
    <div className="account-menu" ref={ref}>
      <button type="button" className="user-chip" aria-haspopup="true" aria-expanded={open} aria-controls="account-menu" onClick={() => setOpen((o) => !o)}>
        {chip}
        <Icon name="chevronDown" />
      </button>
      {open ? (
        <ul id="account-menu" className="account-menu-list">
          {items.map((i) => (
            <li key={i.href}>
              <a href={i.href} aria-current={isActive(i.href) ? "page" : undefined}>
                <Icon name={i.icon} />
                {i.label}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    api<Me>("/auth/me").then((m) => {
      if (!m.user || m.user.type !== "ADMIN" || (m.mfa.required && !m.mfa.passed)) {
        router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
      } else setMe(m);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => setMobileOpen(false), [pathname]);

  if (!me) return <div className="content"><SkeletonRows rows={6} /></div>;

  const isActive = (href: string, also: string[] = []) => (href === "/admin" ? pathname === "/admin" : [href, ...also].some((h) => pathname === h || pathname.startsWith(`${h}/`) || pathname.startsWith(`${h}?`)));
  const logout = async () => {
    await api("/auth/logout", { method: "POST" });
    router.replace("/admin/login");
  };
  const initials = nameInitials(me.user!.name);

  return (
    <MeCtx.Provider value={me}>
      <ToastProvider>
      <ConfirmProvider>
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
                          <a className="nav" href={i.href} aria-current={isActive(i.href, i.also) ? "page" : undefined} title={collapsed ? i.label : undefined}>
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
          </aside>
          <div>
            <header className="topbar">
              <button type="button" className="btn btn-ghost btn-icon" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => (window.innerWidth <= 900 ? setMobileOpen((o) => !o) : setCollapsed((c) => !c))}>
                <Icon name="menu" />
              </button>
              <div className="spacer" />
              <AccountMenu me={me} initials={initials} isActive={isActive} />
              <SignOutButton onSignOut={logout} message="Are you sure you want to sign out? You will need your e-mail address and password to sign in to the admin panel again." />
            </header>
            <main className="content" id="main">{children}</main>
            <footer className="admin-copyright">© {new Date().getFullYear()} Fermeditech B.V. All rights reserved.</footer>
          </div>
        </div>
      </ConfirmProvider>
      </ToastProvider>
    </MeCtx.Provider>
  );
}

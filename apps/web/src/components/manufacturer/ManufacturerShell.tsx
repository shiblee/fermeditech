"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, type Me } from "@/lib/admin-api";
import { Icon } from "../Icon";
import { Wordmark } from "../site/Brand";
import { SkeletonRows, ToastProvider } from "../admin/ui";

const MeCtx = createContext<Me | null>(null);
export const useManufacturerMe = () => useContext(MeCtx)!;

const NAV = [
  { href: "/manufacturer", label: "Overview", icon: "home" },
  { href: "/manufacturer/products", label: "Products", icon: "cart" },
  { href: "/manufacturer/units", label: "Units", icon: "device" },
  { href: "/manufacturer/settings", label: "E-mail settings", icon: "mail" },
];

export function ManufacturerShell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [wrongType, setWrongType] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    api<Me>("/auth/me").then((m) => {
      if (!m.user) return router.replace(`/manufacturer/login?next=${encodeURIComponent(pathname)}`);
      if (m.user.type !== "MANUFACTURER") return setWrongType(true);
      setMe(m);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => setMobileOpen(false), [pathname]);

  const logout = async () => {
    await api("/auth/logout", { method: "POST" });
    router.replace("/manufacturer/login");
  };

  if (wrongType) {
    return (
      <main className="auth-page" id="main">
        <div className="auth-card">
          <div className="brand"><Wordmark /></div>
          <h1>Manufacturer portal</h1>
          <p>You are signed in with an account that is not a manufacturer account.</p>
          <div className="btn-row"><a className="btn btn-primary" href="/admin">Admin panel</a><a className="btn btn-secondary" href="/portal">Customer portal</a><button className="btn btn-ghost" onClick={logout}>Sign out</button></div>
        </div>
      </main>
    );
  }
  if (!me) return <div className="content"><SkeletonRows rows={6} /></div>;
  const u = me.user!;
  const isActive = (href: string) => (href === "/manufacturer" ? pathname === href : pathname.startsWith(href));

  return (
    <MeCtx.Provider value={me}>
      <ToastProvider>
        <a className="skip" href="#main">Skip to content</a>
        <div className="shell" data-mobile-open={mobileOpen}>
          <aside className="sidebar" aria-label="Manufacturer portal">
            <a href="/manufacturer" className="brand"><Wordmark /></a>
            <span className="portal-label">Manufacturer portal</span>
            <nav>
              <ul>
                {NAV.map((i) => (
                  <li key={i.href}>
                    <a className="nav" href={i.href} aria-current={isActive(i.href) ? "page" : undefined}><Icon name={i.icon} /><span className="label">{i.label}</span></a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="bottom">
              <div className="help"><strong>Privacy</strong>Customers are shown by reference number and city only.</div>
            </div>
          </aside>
          <div>
            <header className="topbar">
              <button type="button" className="btn btn-ghost btn-icon mobile-only" aria-label="Menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen((o) => !o)}><Icon name="menu" /></button>
              <div className="spacer" />
              <div className="user-chip">
                <span className="avatar" aria-hidden="true">{`${u.firstName[0] ?? ""}${u.lastName[0] ?? ""}`.toUpperCase()}</span>
                <span className="hide-sm"><strong>{u.firstName} {u.lastName}</strong><br /><span className="muted small">{u.email}</span></span>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={logout} aria-label="Sign out"><Icon name="logout" /><span className="hide-sm">Sign out</span></button>
            </header>
            <main className="content" id="main">{children}</main>
          </div>
        </div>
      </ToastProvider>
    </MeCtx.Provider>
  );
}

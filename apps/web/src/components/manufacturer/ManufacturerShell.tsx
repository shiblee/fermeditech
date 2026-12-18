"use client";
// Frame of the manufacturer area (D50): top bar with the manufacturer's name, Products / Account and sign out.
// The signed-in manufacturer is loaded once and handed to the page.
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { loginPathForBrowser } from "@/lib/manufacturer-auth";
import { Wordmark } from "@/components/site/Brand";
import { Alert, SignOutButton, SkeletonRows, ToastProvider } from "@/components/admin/ui";

export interface ManufacturerMe { manufacturer: { id: string; name: string; productCount: number; logo: { url: string; small: string } | null }; email: string }

const LINKS = [
  { href: "/manufacturer", label: "Products", active: (p: string) => p === "/manufacturer" || p.startsWith("/manufacturer/products") || p.startsWith("/manufacturer/units") },
  { href: "/manufacturer/account", label: "Account", active: (p: string) => p.startsWith("/manufacturer/account") },
];

export function ManufacturerShell({ children }: { children: (me: ManufacturerMe) => ReactNode }) {
  const pathname = usePathname();
  const [me, setMe] = useState<ManufacturerMe | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<ManufacturerMe>("/manufacturer/me").then(setMe).catch((e) => setError(errorText(e))); }, []);
  const signOut = async () => { await api("/auth/logout", { method: "POST" }).catch(() => {}); location.href = loginPathForBrowser(); };

  return (
    <ToastProvider>
      <header className="topbar mfr-topbar" style={{ position: "static", flexWrap: "wrap" }}>
        <a href="/manufacturer" className="mfr-brand" aria-label="Manufacturer home"
          style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-start", gap: 4, textDecoration: "none", font: "800 1.375rem/1 var(--font-heading)", color: "var(--color-navy)" }}>
          <Wordmark />
          <small style={{ display: "block", font: "500 .75rem/1.2 var(--font-body)", color: "var(--color-text-muted)", letterSpacing: 0, textDecoration: "none" }}>Medical technology and oxygen equipment</small>
        </a>
        <span className="badge badge-info">{me?.manufacturer.name ?? "Manufacturer"}</span>
        <nav aria-label="Manufacturer area" className="btn-row" style={{ marginLeft: 16 }}>
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className={`btn btn-sm ${l.active(pathname) ? "btn-secondary" : "btn-ghost"}`} aria-current={l.active(pathname) ? "page" : undefined}>{l.label}</a>
          ))}
        </nav>
        <div className="spacer" />
        {me ? <span className="small muted mfr-email">{me.email}</span> : null}
        <SignOutButton onSignOut={signOut} message="Are you sure you want to sign out? You will need your e-mail address and password to sign in to the manufacturer area again." />
      </header>
      <main className="content" id="main" style={{ maxWidth: 1100, margin: "0 auto" }}>
        {error ? <Alert tone="danger">{error}</Alert> : !me ? <SkeletonRows rows={6} /> : children(me)}
      </main>
    </ToastProvider>
  );
}

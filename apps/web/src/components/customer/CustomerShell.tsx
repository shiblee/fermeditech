"use client";
// Frame of the customer portal (/customer): top bar with the organisation's name and logo (or, for a personal account,
// the company logo and the person's name), the portal menu, the language switch and sign out. The signed-in customer is loaded once and
// handed to the page with the texts. Personal accounts have no branches, so that menu item is hidden for them.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { loginPathForBrowser } from "@/lib/manufacturer-auth";
import { portalLang, pt, setPortalLang, type PortalKey, type PortalLang } from "@/lib/customer-portal";
import { Wordmark } from "@/components/site/Brand";
import { Alert, SignOutButton, SkeletonRows, ToastProvider } from "@/components/admin/ui";

export interface FileRef { id: string; name: string; mimeType: string; url: string }
export interface CustomerMe {
  personal: boolean;
  organization: { id: string; name: string; email: string; phone: string; logo: FileRef | null; loanTerms: FileRef | null } | null;
  location: { id: string; name: string } | null;
  user: { name: string; email: string; locale: string; phone?: string };
  company?: { name: string; logo: string | null } | null;
  profile?: { companyId?: string; address: string; postalCode: string; city: string; contactPerson: string; facilityManager: string };
}
export interface Portal { me: CustomerMe; lang: PortalLang; t: (k: PortalKey, v?: Record<string, string | number>) => string }

const LINKS: { href: string; key: PortalKey; active: (p: string) => boolean }[] = [
  { href: "/customer", key: "navDashboard", active: (p) => p === "/customer" || p.startsWith("/customer/jobs") },
  { href: "/customer/locations", key: "navLocations", active: (p) => p.startsWith("/customer/locations") },
  { href: "/customer/contact", key: "navContact", active: (p) => p.startsWith("/customer/contact") },
  { href: "/customer/account", key: "navAccount", active: (p) => p.startsWith("/customer/account") },
];

export function CustomerShell({ children }: { children: (p: Portal) => ReactNode }) {
  const pathname = usePathname();
  const [lang, setLang] = useState<PortalLang>("nl");
  const [me, setMe] = useState<CustomerMe | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setLang(portalLang());
    document.documentElement.lang = portalLang();
    api<CustomerMe>("/customer/me").then(setMe).catch((e) => setError(errorText(e)));
  }, []);
  const t = useMemo(() => (k: PortalKey, v?: Record<string, string | number>) => pt(lang, k, v), [lang]);
  const signOut = async () => { await api("/auth/logout", { method: "POST" }).catch(() => {}); location.href = loginPathForBrowser("customer"); };

  return (
    <ToastProvider>
      <header className="topbar mfr-topbar" style={{ position: "static", flexWrap: "wrap", rowGap: 8 }}>
        <a href="/customer" className="mfr-brand" aria-label={t("portal")}
          style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-start", gap: 4, textDecoration: "none", font: "800 1.375rem/1 var(--font-heading)", color: "var(--color-navy)" }}>
          <Wordmark />
          <small style={{ display: "block", font: "500 .75rem/1.2 var(--font-body)", color: "var(--color-text-muted)", letterSpacing: 0 }}>{t("portal")}</small>
        </a>
        {me?.organization?.logo ? (
          <img src={me.organization.logo.url} alt={me.organization.name} style={{ maxHeight: 40, maxWidth: 140, objectFit: "contain" }} />
        ) : (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            {/* The company's logo (admin → Companies), then the customer's own name: locations of one company share the logo. */}
            {me?.company?.logo ? <img src={me.company.logo} alt={me.company.name} title={me.company.name} style={{ maxHeight: 48, maxWidth: 160, objectFit: "contain", paddingLeft: 12, borderLeft: "1px solid var(--color-border)" }} /> : null}
            <span className="badge badge-info">{me?.organization?.name ?? me?.user.name ?? t("portal")}</span>
          </span>
        )}
        <nav aria-label={t("portal")} className="btn-row" style={{ marginLeft: 16, flexWrap: "wrap" }}>
          {LINKS.filter((l) => !(me?.personal && l.href === "/customer/locations")).map((l) => (
            <a key={l.href} href={l.href} className={`btn btn-sm ${l.active(pathname) ? "btn-secondary" : "btn-ghost"}`} aria-current={l.active(pathname) ? "page" : undefined}>{t(l.key)}</a>
          ))}
        </nav>
        <div className="spacer" />
        <div className="btn-row" role="group" aria-label={t("language")}>
          {(["nl", "en"] as const).map((l) => (
            <button key={l} type="button" className={`btn btn-sm ${lang === l ? "btn-secondary" : "btn-ghost"}`} aria-pressed={lang === l} onClick={() => lang !== l && setPortalLang(l)}>{l.toUpperCase()}</button>
          ))}
        </div>
        {me ? <span className="small muted mfr-email">{me.user.email}</span> : null}
        <SignOutButton onSignOut={signOut} label={t("signOut")} title={t("signOutTitle")} message={t("signOutMessage")} cancelLabel={t("cancel")} />
      </header>
      <main className="content" id="main" style={{ maxWidth: 1200, margin: "0 auto" }}>
        {error ? <Alert tone="danger">{error}</Alert> : !me ? <SkeletonRows rows={6} /> : children({ me, lang, t })}
      </main>
    </ToastProvider>
  );
}

/** A download button for a document, or a muted "not available yet". */
export function FileButton({ file, label, empty }: { file: FileRef | null; label: string; empty: string }) {
  if (!file) return <span className="small muted">{empty}</span>;
  return <a className="btn btn-secondary btn-sm" href={`${file.url}?download=1`} download={file.name}>{label}</a>;
}

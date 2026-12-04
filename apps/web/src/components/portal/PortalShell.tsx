"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, ApiError, type Me } from "@/lib/admin-api";
import { fmtDay, initialLang, LangCtx, setLangCookie, translate, type PortalLang } from "@/lib/portal-i18n";
import { Icon } from "../Icon";
import { Wordmark } from "../site/Brand";
import { SkeletonRows, ToastProvider } from "../admin/ui";

export interface PortalInfo {
  organizations: { id: string; name: string; isAdmin: boolean }[];
  unreadNotifications: number;
  features: { deviceRegistration: boolean };
  contact: { customerServicePhone?: string; emergencyPhone?: string; customerServiceEmail?: string };
}
interface Ctx { me: Me; info: PortalInfo; refresh: () => Promise<void>; lang: PortalLang }
const PortalCtx = createContext<Ctx | null>(null);
export const usePortal = () => useContext(PortalCtx)!;

const tel = (p?: string) => `tel:${(p ?? "").replace(/[^+0-9]/g, "")}`;

export function LangToggle({ lang, onChange }: { lang: PortalLang; onChange: (l: PortalLang) => void }) {
  return (
    <div className="lang-toggle" role="group" aria-label={translate(lang, "common.language")}>
      {(["nl", "en"] as const).map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} lang={l} onClick={() => onChange(l)}>{l.toUpperCase()}</button>
      ))}
    </div>
  );
}

export function useLangState(preferred?: string) {
  const [lang, setLang] = useState<PortalLang>("nl");
  useEffect(() => {
    const fromCookie = document.cookie.match(/(?:^|;\s*)ft_lang=(nl|en)/)?.[1] as PortalLang | undefined;
    setLang(fromCookie ?? (preferred === "en" || preferred === "nl" ? preferred : initialLang()));
  }, [preferred]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const change = (l: PortalLang) => { setLangCookie(l); setLang(l); };
  return [lang, change] as const;
}

export function PortalShell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [info, setInfo] = useState<PortalInfo | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unverified" | "staff">("loading");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [resent, setResent] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const [lang, setLang] = useLangState(me?.user?.locale);
  const t = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate(lang, k, v);

  const refresh = useCallback(async () => {
    const o = await api<PortalInfo>("/portal/overview");
    setInfo(o);
  }, []);

  useEffect(() => {
    (async () => {
      const m = await api<Me>("/auth/me");
      if (!m.user) return router.replace(`/portal/login?next=${encodeURIComponent(pathname)}`);
      setMe(m);
      if (m.user.type !== "CUSTOMER") return setState("staff");
      if (!m.user.emailVerified) return setState("unverified");
      try {
        await refresh();
        setState("ready");
      } catch (e) {
        if (e instanceof ApiError && e.code === "EMAIL_UNVERIFIED") setState("unverified");
        else throw e;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => setMobileOpen(false), [pathname]);

  const logout = async () => {
    await api("/auth/logout", { method: "POST" });
    router.replace("/portal/login");
  };

  if (state === "loading") return <div className="content"><SkeletonRows rows={6} /></div>;

  if (state !== "ready" || !info || !me) {
    return (
      <LangCtx.Provider value={lang}>
        <main className="auth-page" id="main">
          <div className="auth-card">
            <div className="brand" style={{ justifyContent: "space-between" }}><Wordmark /><LangToggle lang={lang} onChange={setLang} /></div>
            {state === "staff" ? (
              <>
                <h1>{t("portal.name")}</h1>
                <p>{t("auth.staffNotice")}</p>
                <a className="btn btn-primary" href="/admin">Admin</a>
              </>
            ) : (
              <>
                <h1>{t("auth.verifyPendingTitle")}</h1>
                <p>{t("auth.verifyPending", { email: me?.user?.email ?? "" })}</p>
                {resent ? <p role="status" className="muted">{t("auth.resent")}</p> : null}
                <div style={{ display: "grid", gap: 8 }}>
                  <button className="btn btn-primary" disabled={resent} onClick={async () => { await api("/auth/verify-email/resend", { method: "POST" }); setResent(true); }}>{t("auth.resend")}</button>
                  <button className="btn btn-secondary" onClick={logout}>{t("nav.signOut")}</button>
                </div>
              </>
            )}
          </div>
        </main>
      </LangCtx.Provider>
    );
  }

  const orgs = info.organizations;
  const nav = [
    { href: "/portal", label: t("nav.overview"), icon: "home" },
    { href: "/portal/devices", label: t("nav.devices"), icon: "device" },
    { href: "/portal/service", label: t("nav.service"), icon: "wrench" },
    { href: "/portal/rentals", label: t("nav.rentals"), icon: "truck" },
    { href: "/portal/holiday", label: t("nav.holiday"), icon: "plane" },
    { href: "/portal/training", label: t("nav.training"), icon: "graduation" },
    { href: "/portal/quotations", label: t("nav.quotations"), icon: "clipboard" },
    ...orgs.map((o) => ({ href: `/portal/organizations/${o.id}`, label: orgs.length > 1 ? o.name : t("nav.organizations"), icon: "building" })),
    { href: "/portal/notifications", label: t("nav.notifications"), icon: "bell", count: info.unreadNotifications },
    { href: "/portal/profile", label: t("nav.profile"), icon: "user" },
  ];
  const isActive = (href: string) => (href === "/portal" ? pathname === "/portal" : pathname.startsWith(href));
  const u = me.user!;
  const initials = `${u.firstName[0] ?? ""}${u.lastName[0] ?? ""}`.toUpperCase();

  return (
    <LangCtx.Provider value={lang}>
      <PortalCtx.Provider value={{ me, info, refresh, lang }}>
        <ToastProvider>
          <a className="skip" href="#main">{lang === "en" ? "Skip to content" : "Naar de inhoud"}</a>
          <div className="shell" data-mobile-open={mobileOpen}>
            <aside className="sidebar" aria-label={t("portal.name")}>
              <a href="/portal" className="brand"><Wordmark /></a>
              <span className="portal-label">{t("portal.name")}</span>
              <nav>
                <ul>
                  {nav.map((i) => (
                    <li key={i.href}>
                      <a className="nav" href={i.href} aria-current={isActive(i.href) ? "page" : undefined}>
                        <Icon name={i.icon} />
                        <span className="label">{i.label}</span>
                        {"count" in i && i.count ? <span className="nav-count" aria-label={`${i.count} ${t("notif.unread").toLowerCase()}`}>{i.count > 99 ? "99+" : i.count}</span> : null}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
              <div className="bottom">
                {info.contact.emergencyPhone ? (
                  <div className="help">
                    <strong>{t("common.emergency")}</strong>
                    <a href={tel(info.contact.emergencyPhone)}><Icon name="phone" />{info.contact.emergencyPhone}</a>
                  </div>
                ) : null}
                <a className="nav" href={`/${lang}`} style={{ marginTop: 12 }}><Icon name="globe" /><span className="label">{t("nav.website")}</span></a>
              </div>
            </aside>
            <div>
              <header className="topbar">
                <button type="button" className="btn btn-ghost btn-icon mobile-only" aria-label={t("nav.menu")} aria-expanded={mobileOpen} onClick={() => setMobileOpen((o) => !o)}>
                  <Icon name="menu" />
                </button>
                <div className="spacer" />
                <LangToggle lang={lang} onChange={setLang} />
                <a className="btn btn-ghost btn-icon icon-btn" href="/portal/notifications" aria-label={t("nav.notifications")}>
                  <Icon name="bell" />{info.unreadNotifications ? <span className="dot" /> : null}
                </a>
                <div className="user-chip">
                  <span className="avatar" aria-hidden="true">{initials}</span>
                  <span className="hide-sm"><strong>{u.firstName} {u.lastName}</strong><br /><span className="muted small">{u.email}</span></span>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={logout} aria-label={t("nav.signOut")}><Icon name="logout" /><span className="hide-sm">{t("nav.signOut")}</span></button>
              </header>
              <main className="content" id="main">{children}</main>
            </div>
          </div>
        </ToastProvider>
      </PortalCtx.Provider>
    </LangCtx.Provider>
  );
}

/* ───── Shared portal bits ───── */

const TONE: Record<string, string> = {
  SUBMITTED: "info", VERIFICATION_PENDING: "info", CORRECTION_REQUESTED: "warning", APPROVED: "success", REJECTED: "danger",
  REGISTERED: "neutral", ACTIVE: "success", UNAVAILABLE: "warning", RETIRED: "neutral", ARCHIVED: "neutral",
  OK: "success", MAINTENANCE_DUE: "warning", UNDER_MAINTENANCE: "info", UNDER_REPAIR: "danger",
};
export function StatusPill({ kind, value }: { kind: "reg" | "ops" | "mnt"; value: string }) {
  const lang = useContext(LangCtx);
  return <span className={`badge badge-${TONE[value] ?? "neutral"}`}>{translate(lang, `${kind}.${value}` as never)}</span>;
}

export function DateChip({ date }: { date: string }) {
  const lang = useContext(LangCtx);
  const d = new Date(date);
  return (
    <span className="date-chip" aria-label={fmtDay(date, lang)}>
      <b>{d.toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", timeZone: "Europe/Amsterdam" })}</b>
      <span>{d.toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { month: "short", timeZone: "Europe/Amsterdam" })}</span>
    </span>
  );
}

export function PortalPagination({ page, pageCount, onPage }: { page: number; pageCount: number; onPage: (p: number) => void }) {
  const lang = useContext(LangCtx);
  if (pageCount <= 1) return null;
  return (
    <nav className="pagination" aria-label="Pagination">
      <span>{translate(lang, "common.page", { page, count: pageCount })}</span>
      <div className="btn-row">
        <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>{translate(lang, "common.previous")}</button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>{translate(lang, "common.next")}</button>
      </div>
    </nav>
  );
}

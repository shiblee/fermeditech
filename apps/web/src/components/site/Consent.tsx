"use client";
// Cookie consent (spec §32) and first-party analytics (spec §28). Only shown when analytics is switched on.
// Refusing is as easy as accepting; nothing is measured before consent; the choice can be changed any time.
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CONSENT_COOKIE as COOKIE, CONSENT_VERSION as VERSION } from "@/lib/consent";
type Choice = { v: string; analytics: boolean };

const read = (): Choice | null => {
  const m = document.cookie.match(/(?:^|;\s*)ft_consent=([^;]+)/);
  try { const c = m ? (JSON.parse(decodeURIComponent(m[1]!)) as Choice) : null; return c?.v === VERSION ? c : null; } catch { return null; }
};
const consentId = () => {
  let id = document.cookie.match(/(?:^|;\s*)ft_cid=([^;]+)/)?.[1];
  if (!id) { id = crypto.randomUUID().replace(/-/g, ""); document.cookie = `ft_cid=${id}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`; }
  return id;
};
export function track(type: string, label = "") {
  if (typeof window === "undefined" || !read()?.analytics) return;
  const body = JSON.stringify({ type, path: location.pathname, locale: document.documentElement.lang, referrer: document.referrer, label: label.slice(0, 120) });
  if (navigator.sendBeacon) navigator.sendBeacon("/api/public/analytics/events", new Blob([body], { type: "application/json" }));
  else void fetch("/api/public/analytics/events", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true });
}

export function Consent({ labels, privacyHref }: { labels: Record<string, string>; privacyHref?: string }) {
  const t = (k: string) => labels[k] ?? k;
  // Rendered open on the server so the banner paints with the page; the layout's pre-check hides it before
  // first paint for visitors who already chose, and the effect below settles the real state.
  const [open, setOpen] = useState(true);
  const pathname = usePathname();
  const last = useRef("");
  useEffect(() => {
    setOpen(!read());
    const reopen = () => { document.documentElement.classList.remove("consented"); setOpen(true); };
    window.addEventListener("ft:consent-open", reopen);
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest("a");
      if (!a) return;
      const href = a.getAttribute("href") ?? "";
      if (href.startsWith("tel:")) track("phone_click", href.slice(4));
      else if (/\.pdf($|\?)/i.test(href) || href.startsWith("/media/") || href.includes("/api/files/")) track("download", a.textContent?.trim() || href);
    };
    const onTrack = (e: Event) => { const d = (e as CustomEvent<{ type: string; label?: string }>).detail; track(d.type, d.label); };
    document.addEventListener("click", onClick);
    window.addEventListener("ft:track", onTrack);
    return () => { window.removeEventListener("ft:consent-open", reopen); document.removeEventListener("click", onClick); window.removeEventListener("ft:track", onTrack); };
  }, []);
  useEffect(() => {
    const key = pathname + location.search;
    if (last.current === key) return;
    last.current = key;
    track("pageview");
    const q = new URLSearchParams(location.search).get("q");
    if (q) track("search", q);
  }, [pathname]);

  const choose = (analytics: boolean) => {
    document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify({ v: VERSION, analytics }))}; path=/; max-age=${60 * 60 * 24 * 180}; samesite=lax`;
    void fetch("/api/public/analytics/consent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ consentId: consentId(), analytics }) }).catch(() => {});
    setOpen(false);
    if (analytics) track("pageview");
  };
  if (!open) return null;
  return (
    <div className="consent" role="dialog" aria-modal="false" aria-labelledby="consent-title" aria-describedby="consent-text">
      <div className="container-wide consent-inner">
        <div>
          <h2 id="consent-title">{t("consent.title")}</h2>
          <p id="consent-text">{t("consent.text")} {privacyHref ? <a href={privacyHref}>{t("consent.more")}</a> : null}</p>
        </div>
        <div className="consent-actions">
          <button type="button" className="btn btn-secondary" onClick={() => choose(false)}>{t("consent.decline")}</button>
          <button type="button" className="btn btn-secondary" onClick={() => choose(true)}>{t("consent.accept")}</button>
        </div>
      </div>
    </div>
  );
}

export function ConsentLink({ label }: { label: string }) {
  return <button type="button" className="link-button footer-link" onClick={() => window.dispatchEvent(new Event("ft:consent-open"))}>{label}</button>;
}

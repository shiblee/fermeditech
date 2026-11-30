// Public QR scan page (spec §17.5): printed on device labels. Shows the model, maintenance status and
// how to get help — never the owner, address or anything personal. Language: cookie, else browser.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { Icon } from "@/components/Icon";
import { Wordmark } from "@/components/site/Brand";

const API = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";

interface Scan {
  reference: string | null; manufacturerName: string; modelName: string; serialSuffix: string;
  operationalStatus: string; maintenanceStatus: string; lastMaintenanceAt: string | null; nextMaintenanceAt: string | null;
  company: string; contact: { customerServicePhone: string; emergencyPhone: string; customerServiceEmail: string };
}

const T = {
  nl: {
    title: "Apparaatinformatie", serial: "Serienummer eindigt op", status: "Status", maintenance: "Onderhoud", last: "Laatste onderhoud", next: "Volgend onderhoud",
    problem: "Werkt het apparaat niet goed?", problemText: "Bel onze 24/7 storingsdienst. Houd het serienummer bij de hand.", emergency: "Bij direct medisch gevaar: bel 112.",
    service: "Klantenservice", notFound: "Deze QR-code is niet (meer) geldig", notFoundText: "Neem contact op met de klantenservice als u hulp nodig heeft bij dit apparaat.",
    ops: { ACTIVE: "In gebruik", UNAVAILABLE: "Tijdelijk niet beschikbaar", RETIRED: "Buiten gebruik", REGISTERED: "Aangemeld" } as Record<string, string>,
    mnt: { OK: "In orde", MAINTENANCE_DUE: "Onderhoud gepland", UNDER_MAINTENANCE: "In onderhoud", UNDER_REPAIR: "In reparatie" } as Record<string, string>,
    portal: "Eigenaar? Log in op het klantportaal",
  },
  en: {
    title: "Device information", serial: "Serial number ends in", status: "Status", maintenance: "Maintenance", last: "Last maintenance", next: "Next maintenance",
    problem: "Is the device not working properly?", problemText: "Call our 24/7 breakdown service. Keep the serial number at hand.", emergency: "In immediate medical danger: call 112.",
    service: "Customer service", notFound: "This QR code is not (or no longer) valid", notFoundText: "Please contact customer service if you need help with this device.",
    ops: { ACTIVE: "In use", UNAVAILABLE: "Temporarily unavailable", RETIRED: "Retired", REGISTERED: "Registered" } as Record<string, string>,
    mnt: { OK: "OK", MAINTENANCE_DUE: "Maintenance due", UNDER_MAINTENANCE: "Under maintenance", UNDER_REPAIR: "Under repair" } as Record<string, string>,
    portal: "Owner? Sign in to the customer portal",
  },
};
const TONE: Record<string, string> = { ACTIVE: "success", UNAVAILABLE: "warning", RETIRED: "neutral", OK: "success", MAINTENANCE_DUE: "warning", UNDER_MAINTENANCE: "info", UNDER_REPAIR: "danger" };
const tel = (p: string) => `tel:${p.replace(/[^+0-9]/g, "")}`;

export const metadata: Metadata = { title: "Fermeditech", robots: { index: false, follow: false } };

export default async function ScanPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const h = await headers();
  const lang = (h.get("cookie")?.match(/(?:^|;\s*)ft_lang=(nl|en)/)?.[1] ?? (/^\s*en\b/i.test(h.get("accept-language") ?? "") ? "en" : "nl")) as "nl" | "en";
  const t = T[lang];
  const res = await fetch(`${API}/api/public/devices/${encodeURIComponent(token)}`, { cache: "no-store" });
  const d: Scan | null = res.ok ? await res.json() : null;
  const site = d ? null : await fetch(`${API}/api/public/site?locale=${lang}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const contact = d?.contact ?? site?.settings?.contact ?? {};
  const day = (x: string | null) => (x ? new Date(x).toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" }) : "—");

  return (
    <main className="auth-page" id="main">
      <div className="auth-card" style={{ width: "min(520px, 100%)" }}>
        <div className="brand"><Wordmark /></div>
        {d ? (
          <>
            <p className="muted small" style={{ marginBottom: 4 }}>{t.title}{d.reference ? ` · ${d.reference}` : ""}</p>
            <h1>{d.manufacturerName} {d.modelName}</h1>
            <p className="muted">{t.serial} <strong className="mono">…{d.serialSuffix}</strong></p>
            <div className="status-strip" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <div><span className="k">{t.status}</span><span className={`badge badge-${TONE[d.operationalStatus] ?? "neutral"}`}>{t.ops[d.operationalStatus] ?? d.operationalStatus}</span></div>
              <div><span className="k">{t.maintenance}</span><span className={`badge badge-${TONE[d.maintenanceStatus] ?? "neutral"}`}>{t.mnt[d.maintenanceStatus] ?? d.maintenanceStatus}</span></div>
            </div>
            <dl className="facts" style={{ marginBottom: 24 }}>
              <dt>{t.last}</dt><dd>{day(d.lastMaintenanceAt)}</dd>
              <dt>{t.next}</dt><dd>{day(d.nextMaintenanceAt)}</dd>
            </dl>
          </>
        ) : (
          <>
            <h1>{t.notFound}</h1>
            <p className="muted">{t.notFoundText}</p>
          </>
        )}
        <section style={{ borderTop: "1px solid var(--color-border)", paddingTop: 20 }}>
          <h2 style={{ fontSize: "1.0625rem" }}>{t.problem}</h2>
          <p className="small">{t.problemText}</p>
          {contact.emergencyPhone ? <a className="btn btn-danger" style={{ marginBottom: 8 }} href={tel(contact.emergencyPhone)}><Icon name="phone" />24/7: {contact.emergencyPhone}</a> : null}
          {contact.customerServicePhone ? <a className="btn btn-secondary" style={{ marginBottom: 8 }} href={tel(contact.customerServicePhone)}><Icon name="headset" />{t.service}: {contact.customerServicePhone}</a> : null}
          <p className="small" role="note" style={{ marginTop: 8 }}><strong>{t.emergency}</strong></p>
          <p className="small" style={{ textAlign: "center", marginTop: 20 }}><a href="/portal/login">{t.portal}</a></p>
        </section>
      </div>
    </main>
  );
}

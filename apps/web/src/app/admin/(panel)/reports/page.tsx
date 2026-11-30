"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, SkeletonRows, Tabs } from "@/components/admin/ui";
import { BarList, ColumnChart, StatTile } from "@/components/admin/Charts";
import { SERVICE_TYPE_LABEL } from "@/components/admin/service-labels";

interface Web {
  enabled: boolean; days: number;
  totals: { views: number; visitors: number; prevViews: number; prevVisitors: number };
  series: { day: string; views: number; visitors: number }[];
  pages: { path: string; views: number }[]; referrers: { host: string; visits: number }[]; devices: { device: string; visitors: number }[];
  locales: { locale: string; views: number }[]; events: { type: string; label: string | null; count: number }[]; searches: { term: string; count: number }[];
}
interface Ops {
  days: number; inquiries: Record<string, number>; service: Record<string, number>;
  serviceTimes: { type: string; medianFirstResponseHours: number | null; medianResolutionHours: number | null; resolved: number }[];
  quotations: { sent: number; accepted: number; declined: number; acceptedCents: number; acceptanceRate: number | null };
  rentals: { byStatus: Record<string, number>; utilisationPercent: number | null; rentalUnits: number };
  holiday: Record<string, number>; training: { bookings: number; participants: number; certificates: number }; deviceRegistrations: Record<string, number>;
  monthly: { month: string; inquiries: number; service: number; quotesAccepted: number }[];
}
const nf = new Intl.NumberFormat("en-GB");
const pct = (now: number, prev: number) => (prev ? Math.round(((now - prev) / prev) * 1000) / 10 : null);
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
const hours = (h: number | null) => (h === null ? "—" : h < 48 ? `${h} h` : `${Math.round((h / 24) * 10) / 10} days`);
const EVENT_LABEL: Record<string, string> = { download: "Downloads", form_submit: "Forms sent", phone_click: "Phone number clicks", search: "Searches" };

export default function Reports() {
  const can = useCan();
  const [tab, setTab] = useState(can("analytics.view") ? "website" : "operations");
  const [days, setDays] = useState(30);
  const [web, setWeb] = useState<Web | null>(null);
  const [ops, setOps] = useState<Ops | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setError("");
    if (tab === "website") api<Web>(`/admin/reports/website?days=${days}`).then(setWeb).catch((e) => setError(errorText(e)));
    else api<Ops>(`/admin/reports/operations?days=${days}`).then(setOps).catch((e) => setError(errorText(e)));
  }, [tab, days]);
  const shortDay = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  return (
    <>
      <div className="page-header">
        <div><h1>Reports</h1><p>Website use (anonymous, with consent) and operational figures.</p></div>
        <div className="btn-row">
          <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: "auto" }}>
            {[[7, "Last 7 days"], [30, "Last 30 days"], [90, "Last 90 days"], [365, "Last 12 months"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {tab === "operations" ? <a className="btn btn-secondary" href={`/api/admin/reports/operations?days=${days}&format=csv`}>Export CSV</a> : null}
        </div>
      </div>
      <Tabs label="Report" active={tab} onChange={setTab} tabs={[...(can("analytics.view") ? [{ id: "website", label: "Website" }] : []), ...(can("reports.view") ? [{ id: "operations", label: "Operations" }] : [])]} />
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {tab === "website" ? (!web ? <SkeletonRows rows={8} /> : (
        <div style={{ marginTop: 16 }}>
          {!web.enabled ? <Alert tone="info">Website analytics is switched off (Settings → Features). Visitors are only counted after they accept in the cookie banner.</Alert> : null}
          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            <StatTile label="Visitors" value={nf.format(web.totals.visitors)} delta={pct(web.totals.visitors, web.totals.prevVisitors)} />
            <StatTile label="Page views" value={nf.format(web.totals.views)} delta={pct(web.totals.views, web.totals.prevViews)} />
            <StatTile label="Forms sent" value={nf.format(web.events.filter((e) => e.type === "form_submit").reduce((n, e) => n + e.count, 0))} hint="Contact, service, rental, holiday, training" />
            <StatTile label="Phone number clicks" value={nf.format(web.events.filter((e) => e.type === "phone_click").reduce((n, e) => n + e.count, 0))} hint="Mostly from mobile" />
          </div>
          <section className="card"><ColumnChart title="Visitors per day" valueLabel="visitors" data={web.series.map((d) => ({ label: new Date(d.day).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long" }), short: shortDay(d.day), value: d.visitors }))} /></section>
          <div className="grid grid-2" style={{ marginTop: 16 }}>
            <section className="card" style={{ margin: 0 }}><BarList title="Most visited pages" rows={web.pages.map((p) => ({ label: p.path, value: p.views, href: p.path }))} /></section>
            <section className="card" style={{ margin: 0 }}><BarList title="Where visitors come from" rows={web.referrers.map((r) => ({ label: r.host, value: r.visits }))} empty="No external referrers yet (direct visits are not listed)" /></section>
            <section className="card" style={{ margin: 0 }}><BarList title="Devices (visitors)" rows={web.devices.map((d) => ({ label: d.device, value: d.visitors }))} /></section>
            <section className="card" style={{ margin: 0 }}><BarList title="Language (page views)" rows={web.locales.map((l) => ({ label: l.locale.toUpperCase() || "—", value: l.views }))} /></section>
            <section className="card" style={{ margin: 0 }}><BarList title="Search terms" rows={web.searches.map((s) => ({ label: s.term, value: s.count }))} empty="No searches yet" /></section>
            <section className="card" style={{ margin: 0 }}><BarList title="Downloads, forms and calls" rows={web.events.filter((e) => e.type !== "search").map((e) => ({ label: `${EVENT_LABEL[e.type] ?? e.type}${e.label ? `: ${e.label}` : ""}`, value: e.count }))} /></section>
          </div>
        </div>
      )) : null}

      {tab === "operations" ? (!ops ? <SkeletonRows rows={8} /> : (
        <div style={{ marginTop: 16 }}>
          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            <StatTile label="Inquiries" value={nf.format(sum(ops.inquiries))} hint={`${ops.days} days`} />
            <StatTile label="Service requests" value={nf.format(sum(ops.service))} hint={`of which ${ops.service.BREAKDOWN ?? 0} breakdowns`} />
            <StatTile label="Quotation acceptance" value={ops.quotations.acceptanceRate === null ? "—" : `${ops.quotations.acceptanceRate}%`} hint={`${ops.quotations.accepted} of ${ops.quotations.sent} sent · ${new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(ops.quotations.acceptedCents / 100)}`} />
            <StatTile label="Rental utilisation" value={ops.rentals.utilisationPercent === null ? "—" : `${ops.rentals.utilisationPercent}%`} hint={`${ops.rentals.rentalUnits} rental units`} />
          </div>
          <section className="card"><ColumnChart title="Service requests per month" valueLabel="requests" data={ops.monthly.map((m) => ({ label: new Date(`${m.month}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric" }), short: new Date(`${m.month}-01`).toLocaleDateString("en-GB", { month: "short" }), value: m.service }))} /></section>
          <div className="grid grid-2" style={{ marginTop: 16 }}>
            <section className="card" style={{ margin: 0 }}>
              <h2>Response and resolution (median)</h2>
              <table className="data"><thead><tr><th>Type</th><th>First response</th><th>Resolved in</th><th>Resolved</th></tr></thead>
                <tbody>{ops.serviceTimes.length ? ops.serviceTimes.map((s) => <tr key={s.type}><td>{SERVICE_TYPE_LABEL[s.type] ?? s.type}</td><td>{hours(s.medianFirstResponseHours)}</td><td>{hours(s.medianResolutionHours)}</td><td>{s.resolved}</td></tr>) : <tr><td colSpan={4} className="muted">No requests in this period.</td></tr>}</tbody>
              </table>
            </section>
            <section className="card" style={{ margin: 0 }}><BarList title="Inquiries by type" rows={Object.entries(ops.inquiries).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k.toLowerCase().replace("_", " "), value: v }))} /></section>
            <section className="card" style={{ margin: 0 }}><BarList title="Holiday requests by status" rows={Object.entries(ops.holiday).map(([k, v]) => ({ label: k.toLowerCase().replaceAll("_", " "), value: v }))} /></section>
            <section className="card" style={{ margin: 0 }}>
              <h2>Training and devices</h2>
              <table className="data"><tbody>
                <tr><th scope="row">Training bookings</th><td>{ops.training.bookings}</td></tr>
                <tr><th scope="row">Participants</th><td>{ops.training.participants}</td></tr>
                <tr><th scope="row">Certificates issued</th><td>{ops.training.certificates}</td></tr>
                <tr><th scope="row">Device registrations</th><td>{sum(ops.deviceRegistrations)} ({ops.deviceRegistrations.APPROVED ?? 0} approved)</td></tr>
              </tbody></table>
            </section>
          </div>
        </div>
      )) : null}
    </>
  );
}

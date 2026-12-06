"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/admin-api";
import { useCan, useMe } from "@/components/admin/AdminShell";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { MonthlyProgress } from "@/components/admin/MonthlyProgress";

interface Dash {
  widgets: {
    inquiries?: { new: number; adviceNew?: number };
    content?: { awaitingReview: number };
    catalogue?: { products: number; manufacturers: number; manuals: number };
    totals?: Record<"service" | "holiday" | "breakdowns" | "advice" | "contact", { total: number; open: number } | null>;
    email?: { failed: number };
    holiday?: { toReview: number; departingNotReady: number };
    unitReturns?: { overdue: number; items: { reference: string; expectedReturnAt: string; city: string; unit: { id: string; serialNumber: string; productId: string; product: string } }[] };
    service?: { openBreakdowns: number };
  };
}

export default function DashboardPage() {
  const me = useMe();
  const can = useCan();
  const [data, setData] = useState<Dash | null>(null);
  useEffect(() => {
    api<Dash>("/admin/dashboard").then(setData);
  }, []);
  const w = data?.widgets;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Welcome, {me.user!.name}</h1>
        </div>
      </div>
      {!w ? <SkeletonRows rows={6} /> : (
        <>
          {w.content && w.content.awaitingReview > 0 ? (
            <Alert tone="warning">
              {w.content.awaitingReview} language version(s) are waiting for review. <a href="/admin/pages?status=IN_REVIEW">Open review queue</a>
            </Alert>
          ) : null}
          {w.service && w.service.openBreakdowns > 0 ? (
            <Alert tone="danger"><strong>{w.service.openBreakdowns} open breakdown{w.service.openBreakdowns === 1 ? "" : "s"}.</strong> <a href="/admin/breakdowns">Open breakdown queue</a></Alert>
          ) : null}
          {w.holiday && w.holiday.departingNotReady > 0 ? (
            <Alert tone="warning">{w.holiday.departingNotReady} holiday trip{w.holiday.departingNotReady === 1 ? "" : "s"} depart within 14 days without a scheduled delivery. <a href="/admin/holiday">Holiday oxygen</a></Alert>
          ) : null}
          {w.unitReturns && w.unitReturns.overdue > 0 ? (
            <Alert tone="danger">
              {w.unitReturns.overdue} assigned unit{w.unitReturns.overdue === 1 ? " is" : "s are"} past the expected return date:
              <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>
                {w.unitReturns.items.map((a) => (
                  <li key={a.reference}><a href={`/admin/products/${a.unit.productId}/units/${a.unit.id}`}>{a.unit.product} · <span className="mono">{a.unit.serialNumber}</span></a>{a.city ? ` (${a.city})` : ""} · expected back {new Date(a.expectedReturnAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</li>
                ))}
              </ul>
            </Alert>
          ) : null}
          {w.email && w.email.failed > 0 ? (
            <Alert tone="danger">{w.email.failed} e-mail{w.email.failed === 1 ? "" : "s"} failed in the last 7 days. <a href="/admin/email-logs?status=FAILED">Check the e-mail log</a></Alert>
          ) : null}
          {w.inquiries && w.inquiries.new > 0 ? (
            <Alert tone="info">{w.inquiries.new} new contact message{w.inquiries.new === 1 ? "" : "s"} from the website. <a href="/admin/inquiries?status=NEW">Open inbox</a></Alert>
          ) : null}
          {w.inquiries?.adviceNew ? (
            <Alert tone="info">{w.inquiries.adviceNew} new tailored advice request{w.inquiries.adviceNew === 1 ? "" : "s"}. <a href="/admin/advice?status=NEW">Open</a></Alert>
          ) : null}
          {w.catalogue ? (
            <div className="grid grid-3" style={{ marginBottom: 16 }}>
              <a href="/admin/products" className="card kpi" style={{ textDecoration: "none" }}><span className="value">{w.catalogue.products}</span><span className="label">Products</span></a>
              <a href="/admin/manufacturers" className="card kpi" style={{ textDecoration: "none" }}><span className="value">{w.catalogue.manufacturers}</span><span className="label">Manufacturers</span></a>
              <a href="/admin/documents" className="card kpi" style={{ textDecoration: "none" }}><span className="value">{w.catalogue.manuals}</span><span className="label">Product manuals</span></a>
            </div>
          ) : null}
          {w.totals ? (
            <div className="grid kpi-5" style={{ marginBottom: 16 }}>
              {([
                ["service", "/admin/service", "Maintenance and repair", "open"],
                ["holiday", "/admin/holiday", "Holiday oxygen", "open"],
                ["breakdowns", "/admin/breakdowns", "Breakdowns", "open"],
                ["advice", "/admin/advice", "Tailored advice", "new"],
                ["contact", "/admin/inquiries", "Contact messages", "new"],
              ] as const).map(([key, href, label, sub]) => {
                const v = w.totals![key];
                return v ? (
                  <a key={key} href={href} className="card kpi" style={{ textDecoration: "none" }}>
                    <span className="value">{v.total}</span><span className="label">{label}</span>
                    <span className="small muted">{v.open} {sub}</span>
                  </a>
                ) : null;
              })}
            </div>
          ) : null}
        </>
      )}
      {can("reports.view") ? <div style={{ marginTop: 24 }}><MonthlyProgress /></div> : null}
    </>
  );
}

"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/admin-api";
import { useMe } from "@/components/admin/AdminShell";
import { Alert, fmtDate, SkeletonRows } from "@/components/admin/ui";

interface Dash {
  widgets: {
    inquiries?: { open: number; new: number };
    content?: { pages: number; awaitingReview: number; byLocale: Record<string, { live: number; drafts: number; missing: number; completeness: number }> };
    uiStrings?: Record<string, number>;
    media?: { files: number };
    devices?: { pendingRegistrations: number; awaitingCustomer: number; maintenanceDue: number; active: number };
    customers?: { customers: number; portalAccounts: number; organizations: number };
    email?: { failed: number };
    holiday?: { toReview: number; departingNotReady: number };
    rentals?: { requests: number; goingOut: number; overdue: number; out: number };
    quotations?: { awaitingApproval: number; sent: number; acceptedThisMonth: number; acceptedThisMonthCents: number };
    service?: { openBreakdowns: number; openRequests: number; unassigned: number; appointmentsToday: number };
    users?: { staff: number; active: number; withoutMfa: number };
    recentActivity?: { id: number; action: string; entityType: string; entityId: string; createdAt: string; actor: { firstName: string; lastName: string } | null }[];
  };
}

const LANG: Record<string, string> = { nl: "Nederlands", en: "English" };

export default function DashboardPage() {
  const me = useMe();
  const [data, setData] = useState<Dash | null>(null);
  useEffect(() => {
    api<Dash>("/admin/dashboard").then(setData);
  }, []);
  const w = data?.widgets;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Welcome, {me.user!.firstName}</h1>
          <p>Overview of customers, devices, website content and administration.</p>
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
            <Alert tone="danger"><strong>{w.service.openBreakdowns} open breakdown{w.service.openBreakdowns === 1 ? "" : "s"}.</strong> <a href="/admin/service?group=breakdown">Open breakdown queue</a></Alert>
          ) : null}
          {w.service && w.service.unassigned > 0 ? (
            <Alert tone="warning">{w.service.unassigned} new request{w.service.unassigned === 1 ? "" : "s"} without a technician. <a href="/admin/service?technician=none">Assign</a></Alert>
          ) : null}
          {w.quotations && w.quotations.awaitingApproval > 0 && me.permissions.includes("quotations.approve") ? (
            <Alert tone="warning">{w.quotations.awaitingApproval} quotation{w.quotations.awaitingApproval === 1 ? "" : "s"} waiting for your approval. <a href="/admin/quotations?status=PENDING_APPROVAL">Review</a></Alert>
          ) : null}
          {w.holiday && w.holiday.departingNotReady > 0 ? (
            <Alert tone="warning">{w.holiday.departingNotReady} holiday trip{w.holiday.departingNotReady === 1 ? "" : "s"} depart within 14 days without a scheduled delivery. <a href="/admin/holiday?view=departing">Holiday oxygen</a></Alert>
          ) : null}
          {w.rentals && w.rentals.overdue > 0 ? (
            <Alert tone="danger">{w.rentals.overdue} rental{w.rentals.overdue === 1 ? " is" : "s are"} past the return date. <a href="/admin/rentals?view=returnsDue">Returns</a></Alert>
          ) : null}
          {w.rentals && (w.rentals.requests > 0 || w.rentals.goingOut > 0) ? (
            <Alert tone="info">{w.rentals.requests} new rental request{w.rentals.requests === 1 ? "" : "s"} · {w.rentals.goingOut} going out within 2 days. <a href="/admin/rentals">Rentals</a></Alert>
          ) : null}
          {w.devices && w.devices.pendingRegistrations > 0 ? (
            <Alert tone="info">{w.devices.pendingRegistrations} device registration{w.devices.pendingRegistrations === 1 ? "" : "s"} waiting for verification. <a href="/admin/devices?registration=SUBMITTED">Open queue</a></Alert>
          ) : null}
          {w.email && w.email.failed > 0 ? (
            <Alert tone="danger">{w.email.failed} e-mail{w.email.failed === 1 ? "" : "s"} failed in the last 7 days. <a href="/admin/email-logs?status=FAILED">Check the e-mail log</a></Alert>
          ) : null}
          {w.inquiries && w.inquiries.new > 0 ? (
            <Alert tone="info">{w.inquiries.new} new inquir{w.inquiries.new === 1 ? "y" : "ies"} from the website. <a href="/admin/inquiries?status=NEW">Open inbox</a></Alert>
          ) : null}
          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            {w.inquiries ? <a href="/admin/inquiries" className="card kpi" style={{ textDecoration: "none" }}><span className="value">{w.inquiries.open}</span><span className="label">Open inquiries ({w.inquiries.new} new)</span></a> : null}
            {w.service ? <a href="/admin/service" className="card kpi" style={{ textDecoration: "none" }}><span className="value">{w.service.openRequests + w.service.openBreakdowns}</span><span className="label">Open service requests · {w.service.appointmentsToday} appointment{w.service.appointmentsToday === 1 ? "" : "s"} today</span></a> : null}
            {w.rentals ? <a href="/admin/rentals/calendar" className="card kpi" style={{ textDecoration: "none" }}><span className="value">{w.rentals.out}</span><span className="label">Units rented out now</span></a> : null}
            {w.quotations ? <a href="/admin/quotations?status=SENT" className="card kpi" style={{ textDecoration: "none" }}><span className="value">{w.quotations.sent}</span><span className="label">Quotations awaiting the customer · {w.quotations.acceptedThisMonth} accepted this month ({new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(w.quotations.acceptedThisMonthCents / 100)})</span></a> : null}
            {w.devices ? <a href="/admin/devices?operational=ACTIVE" className="card kpi" style={{ textDecoration: "none" }}><span className="value">{w.devices.active}</span><span className="label">Active customer devices</span></a> : null}
            {w.devices ? <a href="/admin/devices?maintenance=MAINTENANCE_DUE" className="card kpi" style={{ textDecoration: "none" }}><span className="value">{w.devices.maintenanceDue}</span><span className="label">Devices due for maintenance</span></a> : null}
            {w.customers ? <a href="/admin/customers?account=yes" className="card kpi" style={{ textDecoration: "none" }}><span className="value">{w.customers.portalAccounts}</span><span className="label">Portal accounts · {w.customers.organizations} organizations</span></a> : null}
            {w.content ? <div className="card kpi"><span className="value">{w.content.pages}</span><span className="label">Pages</span></div> : null}
            {w.content ? <div className="card kpi"><span className="value">{w.content.awaitingReview}</span><span className="label">Awaiting review</span></div> : null}
            {w.media ? <div className="card kpi"><span className="value">{w.media.files}</span><span className="label">Media files</span></div> : null}
            {w.users ? <div className="card kpi"><span className="value">{w.users.active}</span><span className="label">Active admin users{w.users.withoutMfa ? ` · ${w.users.withoutMfa} without MFA` : ""}</span></div> : null}
          </div>
          <div className="grid grid-2">
            {w.content ? (
              <section className="card" aria-labelledby="tc">
                <div className="card-head"><h2 id="tc">Translation completeness</h2><a href="/admin/pages">Pages</a></div>
                {Object.entries(w.content.byLocale).map(([l, s]) => (
                  <div key={l} style={{ marginBottom: 18 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                      <strong>{LANG[l] ?? l}</strong>
                      <span className="muted small">{s.live} live · {s.drafts} draft · {s.missing} missing · {s.completeness}% complete</span>
                    </div>
                    <div className="progress" role="progressbar" aria-valuenow={s.completeness} aria-valuemin={0} aria-valuemax={100} aria-label={`${LANG[l] ?? l} page completeness`}>
                      <span style={{ width: `${s.completeness}%` }} />
                    </div>
                  </div>
                ))}
                {w.uiStrings ? (
                  <p className="muted small" style={{ margin: 0 }}>
                    Interface texts: {Object.entries(w.uiStrings).map(([l, p]) => `${l.toUpperCase()} ${p}%`).join(" · ")}
                  </p>
                ) : null}
              </section>
            ) : null}
            {w.recentActivity ? (
              <section className="card" aria-labelledby="ra">
                <div className="card-head"><h2 id="ra">Recent activity</h2><a href="/admin/audit">Audit log</a></div>
                {w.recentActivity.length === 0 ? <p className="muted">No activity yet.</p> : (
                  <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                    {w.recentActivity.map((a) => (
                      <li key={a.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: "1px solid var(--color-border)" }}>
                        <span><strong>{a.actor ? `${a.actor.firstName} ${a.actor.lastName}` : "System"}</strong> · <span className="mono">{a.action}</span></span>
                        <span className="muted small">{fmtDate(a.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : null}
          </div>
        </>
      )}
    </>
  );
}

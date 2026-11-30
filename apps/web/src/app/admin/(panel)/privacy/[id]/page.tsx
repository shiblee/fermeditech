"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Dialog, fmtDate, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

const PRIV_TYPE: Record<string, string> = { ACCESS: "Access (art. 15)", RECTIFICATION: "Rectification (art. 16)", ERASURE: "Erasure (art. 17)", RESTRICTION: "Restriction (art. 18)", PORTABILITY: "Portability (art. 20)", OBJECTION: "Objection (art. 21)" };
interface R {
  id: string; reference: string; type: string; email: string; name: string | null; details: string | null; status: string; dueAt: string; createdAt: string; verifiedAt: string | null; resolution: string | null; exportKey: string | null; source: string; locale: string; overdue: boolean;
  customer: { id: string; name: string; email: string; anonymizedAt: string | null; userId: string | null; _count: Record<string, number> } | null;
}

export default function PrivacyRequest({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [r, setR] = useState<R | null>(null);
  const [error, setError] = useState("");
  const [erase, setErase] = useState<string | null>(null);
  const [close, setClose] = useState<{ to: string; resolution: string } | null>(null);
  const load = useCallback(() => api<R>(`/admin/privacy/${id}`).then(setR).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { void load(); }, [load]);
  if (!r) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={8} />;
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); await load(); return true; } catch (e) { toast(errorText(e), true); return false; } };
  const open = !["COMPLETED", "REJECTED"].includes(r.status);
  const counts = r.customer ? Object.entries(r.customer._count).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k.replace(/([A-Z])/g, " $1").toLowerCase()}`).join(", ") : "";
  return (
    <>
      <div className="page-header">
        <div><p className="small"><a href="/admin/privacy">← Privacy requests</a></p><h1><span className="mono">{r.reference}</span> · {PRIV_TYPE[r.type]}</h1><p>{r.email}{r.name ? ` (${r.name})` : ""} · received {fmtDate(r.createdAt)} via {r.source} · {r.locale.toUpperCase()}</p></div>
        <span className={`badge badge-${r.overdue ? "danger" : "info"}`}>due {fmtDate(r.dueAt)}{r.overdue ? " · overdue" : ""}</span>
      </div>
      {r.status === "RECEIVED" ? <Alert tone="warning">The requester has not yet confirmed from their e-mail address. Do not disclose or delete anything before that.</Alert> : r.verifiedAt ? <Alert tone="success">Identity confirmed {fmtDate(r.verifiedAt)} ({r.source === "portal" ? "signed-in portal account" : "e-mail link"}).</Alert> : null}
      <div className="split">
        <section className="card">
          <h2>Request</h2>
          <p style={{ whiteSpace: "pre-wrap" }}>{r.details || <span className="muted">No details given.</span>}</p>
          <h2>Data found</h2>
          {r.customer ? (
            <p>{r.customer.anonymizedAt ? <><strong>Anonymised</strong> on {fmtDate(r.customer.anonymizedAt)}.</> : <><a href={`/admin/customers/${r.customer.id}`}>{r.customer.name}</a>: {counts || "customer record only"}{r.customer.userId ? ", portal account" : ""}.</>}</p>
          ) : <p className="muted">No customer record with this e-mail address. Reply that we hold no data (or check other addresses the requester mentions).</p>}
          {r.resolution ? <><h2>Outcome</h2><p style={{ whiteSpace: "pre-wrap" }}>{r.resolution}</p></> : null}
        </section>
        <aside className="card">
          <h2>Actions</h2>
          <div style={{ display: "grid", gap: 8 }}>
            {can("privacy.export") && r.customer && r.status !== "RECEIVED" ? <button className="btn btn-secondary" onClick={() => run(() => api(`/admin/privacy/${id}/export`, { method: "POST" }), "Export created")}>{r.exportKey ? "Recreate data export" : "Create data export"}</button> : null}
            {r.exportKey ? <a className="btn btn-ghost" href={`/api/admin/privacy/${id}/export`}>Download export (JSON)</a> : null}
            {can("privacy.delete") && r.type === "ERASURE" && r.customer && !r.customer.anonymizedAt && r.status !== "RECEIVED" ? <button className="btn btn-danger" onClick={() => setErase("")}>Anonymise customer data…</button> : null}
            {open && can("privacy.edit") ? (
              <>
                {r.status === "IDENTITY_VERIFIED" ? <button className="btn btn-secondary" onClick={() => run(() => api(`/admin/privacy/${id}/status`, { body: { to: "IN_PROGRESS" } }), "In progress")}>Start handling</button> : null}
                <button className="btn btn-success" disabled={r.status === "RECEIVED"} onClick={() => setClose({ to: "COMPLETED", resolution: "" })}>Complete…</button>
                <button className="btn btn-ghost" onClick={() => setClose({ to: "REJECTED", resolution: "" })}>Reject…</button>
              </>
            ) : null}
          </div>
          <p className="small muted" style={{ marginTop: 12 }}>For access and portability, send the export securely (e.g. through the portal or an encrypted channel), not as a plain e-mail attachment.</p>
        </aside>
      </div>
      <Dialog open={erase !== null} onClose={() => setErase(null)} title="Anonymise customer data"
        footer={<><button className="btn btn-secondary" onClick={() => setErase(null)}>Cancel</button><button className="btn btn-danger" disabled={erase !== r.email} onClick={async () => { if (await run(() => api(`/admin/privacy/${id}/erase`, { body: { confirm: erase } }), "Data anonymised")) setErase(null); }}>Anonymise permanently</button></>}>
        <p>Name, contact details, addresses, notes, messages and health details are removed and the portal account is closed. <strong>This cannot be undone.</strong></p>
        <p className="small">Kept without identifying the person, because the law requires it: quotations (accounting, 7 years) and device service history (medical device traceability). Mention this in the outcome.</p>
        <TextField label={`Type ${r.email} to confirm`} value={erase ?? ""} onChange={setErase} />
      </Dialog>
      <Dialog open={Boolean(close)} onClose={() => setClose(null)} title={close?.to === "COMPLETED" ? "Complete request" : "Reject request"}
        footer={<><button className="btn btn-secondary" onClick={() => setClose(null)}>Cancel</button><button className="btn btn-primary" disabled={!close?.resolution.trim()} onClick={async () => { if (await run(() => api(`/admin/privacy/${id}/status`, { body: close }), "Saved and sent")) setClose(null); }}>Save and inform requester</button></>}>
        <TextField label="Outcome (sent to the requester)" value={close?.resolution ?? ""} onChange={(resolution) => setClose({ ...close!, resolution })} multiline rows={5} max={3000} />
        {close?.to === "REJECTED" ? <p className="small muted">State the legal ground for rejecting (art. 12(5) or a specific exception).</p> : null}
      </Dialog>
    </>
  );
}

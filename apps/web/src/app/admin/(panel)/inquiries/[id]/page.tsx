"use client";
import { use, useCallback, useEffect, useState } from "react";
import { WORKFLOWS } from "@fermeditech/shared";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

const STATUS_LABEL: Record<string, string> = { NEW: "New", IN_PROGRESS: "In progress", AWAITING_CUSTOMER: "Awaiting customer", RESOLVED: "Resolved", CONVERTED: "Converted", CLOSED: "Closed", SPAM: "Spam" };
const NOTE_LABEL: Record<string, string> = { NOTE: "Note", CALL: "Phone call", EMAIL_OUT: "E-mail sent", EMAIL_IN: "E-mail received", STATUS: "Status" };

interface Detail {
  id: string; reference: string; type: string; status: string; priority: string; subject: string | null; message: string | null; locale: string; source: string;
  createdAt: string; privacyAckAt: string; assignedTo: string | null; followUpAt: string | null; tags: string[];
  payload: Record<string, string> | null; customer: { id: string; name: string; email: string; phone: string | null };
  product: { id: string; name: string } | null; otherInquiries: number;
  staff: { id: string; firstName: string; lastName: string }[];
  notes: { id: string; kind: string; body: string; actor: string | null; createdAt: string }[];
}

export default function InquiryDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [note, setNote] = useState({ body: "", kind: "NOTE" });
  const [meta, setMeta] = useState({ assignedTo: "", priority: "NORMAL", followUpAt: "", tags: "" });
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const r = await api<Detail>(`/admin/inquiries/${id}`);
    setD(r);
    setMeta({ assignedTo: r.assignedTo ?? "", priority: r.priority, followUpAt: r.followUpAt ? r.followUpAt.slice(0, 10) : "", tags: r.tags.join(", ") });
  }, [id]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);

  if (!d) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={8} />;
  const next = (WORKFLOWS.inquiry.transitions as Record<string, readonly string[]>)[d.status] ?? [];
  const p = d.payload ?? {};

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setError("");
    try { await fn(); toast(ok); await load(); } catch (e) { setError(errorText(e)); }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <p className="small"><a href="/admin/inquiries">← All inquiries</a></p>
          <h1><span className="mono">{d.reference}</span> · {d.subject}</h1>
          <p>Received {fmtDate(d.createdAt)} via {d.source} · {d.locale.toUpperCase()} · privacy statement accepted {fmtDate(d.privacyAckAt)}</p>
        </div>
        <span className="badge badge-info" style={{ fontSize: ".9375rem" }}>{STATUS_LABEL[d.status] ?? d.status}</span>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="split">
        <div>
          <section className="card">
            <h2>Message</h2>
            <p style={{ whiteSpace: "pre-wrap" }}>{d.message}</p>
            {d.product ? <p className="small">Product: <a href={`/admin/products/${d.product.id}`}>{d.product.name}</a></p> : null}
          </section>
          <section className="card">
            <h2>History</h2>
            {can("inquiries.edit") ? (
              <div style={{ marginBottom: 16 }}>
                <div className="grid grid-3">
                  <SelectField label="Type" value={note.kind} onChange={(kind) => setNote({ ...note, kind })} options={["NOTE", "CALL", "EMAIL_OUT", "EMAIL_IN"].map((k) => ({ value: k, label: NOTE_LABEL[k]! }))} />
                </div>
                <TextField label="Internal note" value={note.body} onChange={(body) => setNote({ ...note, body })} multiline rows={3} max={4000} hint="Internal only. Not sent to the customer." />
                <button className="btn btn-primary btn-sm" disabled={!note.body.trim()} onClick={() => run(async () => { await api(`/admin/inquiries/${id}/notes`, { body: note }); setNote({ body: "", kind: "NOTE" }); }, "Note added")}>Add to history</button>
              </div>
            ) : null}
            {d.notes.length === 0 ? <p className="muted">No history yet.</p> : (
              <ol style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {d.notes.map((n) => (
                  <li key={n.id} style={{ borderLeft: "3px solid var(--color-border-strong)", padding: "4px 0 12px 14px", marginBottom: 8 }}>
                    <div className="small muted"><strong>{NOTE_LABEL[n.kind] ?? n.kind}</strong> · {n.actor ?? "System"} · {fmtDate(n.createdAt)}</div>
                    <div style={{ whiteSpace: "pre-wrap" }}>{n.body}</div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
        <aside>
          <section className="card">
            <h2>Contact</h2>
            <p style={{ margin: 0 }}><strong>{d.customer.name}</strong>{p.organization ? <><br />{p.organization}</> : null}</p>
            <p><a href={`mailto:${d.customer.email}?subject=${encodeURIComponent(`${d.reference}: ${d.subject ?? ""}`)}`}>{d.customer.email}</a>{p.phone ? <><br /><a href={`tel:${p.phone}`}>{p.phone}</a></> : null}</p>
            {p.address || p.postalCode ? <p className="small">{p.address}{p.address && p.postalCode ? ", " : ""}{p.postalCode}</p> : null}
            {d.otherInquiries ? <p className="small muted">{d.otherInquiries} other inquir{d.otherInquiries === 1 ? "y" : "ies"} from this customer.</p> : null}
          </section>
          {can("inquiries.transition") && ["NEW", "IN_PROGRESS", "AWAITING_CUSTOMER"].includes(d.status) && (can("service_requests.create") || can("quotations.create")) ? (
            <section className="card">
              <h2>Convert</h2>
              <p className="small muted">Create the follow-up record with this customer and message. The inquiry is marked converted and links to it.</p>
              <div style={{ display: "grid", gap: 8 }}>
                {can("service_requests.create") ? (
                  <div className="btn-row">
                    <select aria-label="Service type" id="cv-type" defaultValue={d.type === "BREAKDOWN" || d.type === "REPAIR" ? d.type : "MAINTENANCE"} style={{ width: "auto" }}>
                      {["MAINTENANCE", "REPAIR", "BREAKDOWN", "INSPECTION", "INSTALLATION"].map((t) => <option key={t} value={t}>{t.toLowerCase()}</option>)}
                    </select>
                    <button className="btn btn-secondary btn-sm" onClick={() => run(async () => {
                      const r = await api<{ path: string }>(`/admin/inquiries/${id}/convert`, { body: { to: "SERVICE", serviceType: (document.getElementById("cv-type") as HTMLSelectElement).value } });
                      location.href = r.path;
                    }, "Service request created")}>To service request</button>
                  </div>
                ) : null}
                {can("quotations.create") ? <button className="btn btn-secondary btn-sm" onClick={() => run(async () => { const r = await api<{ path: string }>(`/admin/inquiries/${id}/convert`, { body: { to: "QUOTATION" } }); location.href = r.path; }, "Draft quotation created")}>To draft quotation</button> : null}
              </div>
            </section>
          ) : null}
          {can("inquiries.transition") && next.length ? (
            <section className="card">
              <h2>Status</h2>
              <div style={{ display: "grid", gap: 8 }}>
                {next.filter((s) => s !== "CONVERTED").map((s) => (
                  <button key={s} className={`btn ${s === "SPAM" ? "btn-danger" : s === "RESOLVED" || s === "CLOSED" ? "btn-success" : "btn-secondary"}`} onClick={() => run(() => api(`/admin/inquiries/${id}/transition`, { body: { to: s } }), `Moved to ${STATUS_LABEL[s]}`)}>
                    {s === "IN_PROGRESS" && d.status === "NEW" ? "Start handling" : `Mark as ${STATUS_LABEL[s]?.toLowerCase()}`}
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          <section className="card">
            <h2>Handling</h2>
            <fieldset disabled={!can("inquiries.edit")} style={{ border: 0, padding: 0, margin: 0 }}>
              <SelectField label="Assigned to" value={meta.assignedTo} onChange={(assignedTo) => setMeta({ ...meta, assignedTo })} options={[{ value: "", label: "Unassigned" }, ...d.staff.map((s) => ({ value: s.id, label: `${s.firstName} ${s.lastName}` }))]} />
              <SelectField label="Priority" value={meta.priority} onChange={(priority) => setMeta({ ...meta, priority })} options={["LOW", "NORMAL", "HIGH", "URGENT"].map((v) => ({ value: v, label: v.toLowerCase() }))} />
              <div className="field"><label htmlFor="fu">Follow up on</label><input id="fu" type="date" value={meta.followUpAt} onChange={(e) => setMeta({ ...meta, followUpAt: e.target.value })} /></div>
              <TextField label="Tags (comma-separated)" value={meta.tags} onChange={(tags) => setMeta({ ...meta, tags })} />
              <button className="btn btn-primary btn-sm" onClick={() => run(() => api(`/admin/inquiries/${id}`, { method: "PUT", body: {
                assignedTo: meta.assignedTo || null, priority: meta.priority, followUpAt: meta.followUpAt ? new Date(meta.followUpAt).toISOString() : null,
                tags: meta.tags.split(",").map((t) => t.trim()).filter(Boolean),
              } }), "Saved")}>Save</button>
            </fieldset>
          </section>
        </aside>
      </div>
    </>
  );
}

"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Dialog, fmtDate, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { Icon } from "@/components/Icon";

interface P { id: string; name: string; email: string | null; role: string | null; attendedAt: string | null; passedAt: string | null; result: string | null; certificate: { id: string; number: string; revokedAt: string | null; verifyToken: string } | null }
interface S {
  id: string; startsAt: string; endsAt: string; location: string | null; capacity: number | null; status: string; isPrivate: boolean; language: string; seatsTaken: number;
  course: { translations: { locale: string; title: string }[] }; trainer: { name: string } | null;
  bookings: { id: string; reference: string; status: string; organizationName: string | null; notes: string | null; customer: { id: string; name: string; email: string; phone: string | null }; participants: P[] }[];
}
const LABEL: Record<string, string> = { REQUESTED: "Requested", WAITLISTED: "Waiting list", CONFIRMED: "Confirmed", COMPLETED: "Completed", CANCELLED: "Cancelled" };
const TONE: Record<string, string> = { REQUESTED: "info", WAITLISTED: "warning", CONFIRMED: "success", COMPLETED: "neutral", CANCELLED: "neutral" };

export default function SessionDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [s, setS] = useState<S | null>(null);
  const [error, setError] = useState("");
  const [cancel, setCancel] = useState<string | null>(null);
  const load = useCallback(() => api<S>(`/admin/training/sessions/${id}`).then(setS).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { void load(); }, [load]);
  if (!s) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={8} />;
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); await load(); } catch (e) { toast(errorText(e), true); } };
  const title = (s.course.translations.find((t) => t.locale === "nl") ?? s.course.translations[0])?.title;
  const started = new Date(s.startsAt) <= new Date();
  const ended = new Date(s.endsAt) <= new Date();
  const active = s.bookings.filter((b) => ["CONFIRMED", "COMPLETED"].includes(b.status));
  const others = s.bookings.filter((b) => !["CONFIRMED", "COMPLETED"].includes(b.status));

  return (
    <>
      <div className="page-header">
        <div><p className="small"><a href="/admin/training">← Training</a></p><h1>{title}</h1><p>{fmtDate(s.startsAt)} – {new Date(s.endsAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {s.location ?? "—"} · {s.trainer?.name ?? "no trainer"} · {s.language.toUpperCase()}</p></div>
        <div className="btn-row">
          <span className="badge badge-info">{s.seatsTaken}{s.capacity !== null ? ` / ${s.capacity}` : ""} seats</span>
          {s.status === "SCHEDULED" && can("training.transition") ? (
            <>
              {ended ? <button className="btn btn-success" onClick={() => run(() => api(`/admin/training/sessions/${id}/status`, { body: { status: "COMPLETED" } }), "Session completed")}>Mark session completed</button> : null}
              <button className="btn btn-danger" onClick={() => setCancel("")}>Cancel session</button>
            </>
          ) : <span className="badge badge-neutral">{s.status.toLowerCase()}</span>}
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!started ? <Alert tone="info">Attendance and results can be recorded once the session has started. Certificates need attendance, a pass and approval rights.</Alert> : null}

      <section className="card">
        <h2>Participants ({active.reduce((n, b) => n + b.participants.length, 0)})</h2>
        {active.length === 0 ? <p className="muted">No confirmed bookings.</p> : (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Participant</th><th>Booking</th><th>Attended</th><th>Passed</th><th>Result</th><th>Certificate</th></tr></thead>
            <tbody>{active.flatMap((b) => b.participants.map((p) => (
              <tr key={p.id}>
                <td><strong>{p.name}</strong>{p.role ? <div className="small muted">{p.role}</div> : null}</td>
                <td className="small"><span className="mono">{b.reference}</span><div className="muted">{b.organizationName ?? b.customer.name}</div></td>
                <td><input type="checkbox" aria-label={`${p.name} attended`} disabled={!started || !can("training.edit")} checked={Boolean(p.attendedAt)} onChange={(e) => run(() => api(`/admin/training/participants/${p.id}`, { method: "PUT", body: { attended: e.target.checked, passed: e.target.checked && Boolean(p.passedAt), result: p.result ?? "" } }), "Saved")} style={{ width: 20, height: 20 }} /></td>
                <td><input type="checkbox" aria-label={`${p.name} passed`} disabled={!started || !p.attendedAt || !can("training.edit")} checked={Boolean(p.passedAt)} onChange={(e) => run(() => api(`/admin/training/participants/${p.id}`, { method: "PUT", body: { attended: true, passed: e.target.checked, result: p.result ?? "" } }), "Saved")} style={{ width: 20, height: 20 }} /></td>
                <td className="small">{p.result ?? ""}</td>
                <td className="small">
                  {p.certificate && !p.certificate.revokedAt ? (
                    <><a href={`/api/admin/training/certificates/${p.certificate.id}/pdf`} target="_blank" rel="noopener" className="mono">{p.certificate.number}</a>
                      {can("training.approve") ? <button className="btn btn-ghost btn-sm" onClick={() => { const reason = prompt("Reason for revoking this certificate?"); if (reason) void run(() => api(`/admin/training/certificates/${p.certificate!.id}/revoke`, { body: { reason } }), "Revoked"); }}>Revoke</button> : null}</>
                  ) : p.passedAt && can("training.approve") ? (
                    <button className="btn btn-success btn-sm" onClick={() => run(() => api(`/admin/training/participants/${p.id}/certificate`, { method: "POST" }), "Certificate issued")}><Icon name="award" />Issue</button>
                  ) : p.certificate?.revokedAt ? <span className="badge badge-danger">revoked</span> : <span className="muted">—</span>}
                </td>
              </tr>
            )))}</tbody>
          </table></div>
        )}
      </section>

      <section className="card">
        <h2>Bookings</h2>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Reference</th><th>Booked by</th><th>Participants</th><th>Status</th><th /></tr></thead>
          <tbody>{[...active, ...others].map((b) => (
            <tr key={b.id}>
              <td className="mono">{b.reference}</td>
              <td className="small">{b.organizationName ? <><strong>{b.organizationName}</strong><br /></> : null}<a href={`/admin/customers/${b.customer.id}`}>{b.customer.name}</a><div className="muted">{b.customer.email}{b.customer.phone ? ` · ${b.customer.phone}` : ""}</div>{b.notes ? <div>“{b.notes}”</div> : null}</td>
              <td className="small">{b.participants.map((p) => p.name).join(", ")}</td>
              <td><span className={`badge badge-${TONE[b.status]}`}>{LABEL[b.status]}</span></td>
              <td>{can("training.transition") ? (
                <div className="btn-row">
                  {["REQUESTED", "WAITLISTED"].includes(b.status) ? <button className="btn btn-success btn-sm" onClick={() => run(() => api(`/admin/training/bookings/${b.id}/transition`, { body: { to: "CONFIRMED" } }), "Confirmed")}>Confirm</button> : null}
                  {["REQUESTED", "WAITLISTED", "CONFIRMED"].includes(b.status) ? <button className="btn btn-ghost btn-sm" onClick={() => { if (confirm("Cancel this booking and inform the customer?")) void run(() => api(`/admin/training/bookings/${b.id}/transition`, { body: { to: "CANCELLED" } }), "Cancelled"); }}>Cancel</button> : null}
                </div>
              ) : null}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>

      <Dialog open={cancel !== null} onClose={() => setCancel(null)} title="Cancel session"
        footer={<><button className="btn btn-secondary" onClick={() => setCancel(null)}>Back</button><button className="btn btn-danger" disabled={!cancel?.trim()} onClick={async () => { await run(() => api(`/admin/training/sessions/${id}/status`, { body: { status: "CANCELLED", note: cancel } }), "Session cancelled"); setCancel(null); }}>Cancel session</button></>}>
        <p>All bookings are cancelled and the bookers are informed by e-mail.</p>
        <TextField label="Message to the bookers" value={cancel ?? ""} onChange={setCancel} multiline rows={3} required placeholder="e.g. trainer ill; we will contact you for a new date" />
      </Dialog>
    </>
  );
}

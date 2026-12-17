"use client";
// Customer requests: care organisations that asked for customer-portal access on the website form. The list works like the
// other admin queues (search, status filter, pages); "View details" opens the full request, where the admin picks the customer
// the person belongs to and approves, or rejects it.
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Dialog, Empty, fmtDate, Pagination, Select, SelectField, SkeletonRows, TextField, useConfirm, useToast } from "@/components/admin/ui";

interface AccessRequest {
  id: string; organization: string; branch: string; name: string; email: string; phone: string; message: string; locale: string; status: string;
  createdAt: string; handledAt: string | null; handledBy: string | null; customer: { id: string; name: string } | null; emailInUse: boolean; rejectionReason: string;
}
interface Page { items: AccessRequest[]; total: number; pageCount: number; counts: Record<string, number> }

const STATUS: Record<string, { label: string; tone: string }> = {
  PENDING: { label: "New", tone: "warning" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "neutral" },
};
const StatusBadge = ({ status }: { status: string }) => <span className={`badge badge-${STATUS[status]?.tone ?? "neutral"}`}>{STATUS[status]?.label ?? status}</span>;

export function AccessRequests() {
  const [f, setF] = useState({ q: "", status: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<AccessRequest | null>(null);
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    if (f.q) qs.set("q", f.q);
    if (f.status) qs.set("status", f.status);
    api<Page>(`/admin/customer-access-requests?${qs}`).then((d) => { setData(d); setError(""); }).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };
  const all = data ? Object.values(data.counts).reduce((a, n) => a + n, 0) : 0;

  return (
    <>
      <div className="page-header">
        <div><h1>Customer requests</h1></div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="inquiry-toolbar toolbar-search-first">
        <input type="search" aria-label="Search requests" placeholder="Name, e-mail or phone…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        <Select keepOrder aria-label="Filter by status" value={f.status} onChange={(e) => setFilter({ status: e.target.value })}>
          <option value="">All statuses{data ? ` (${all})` : ""}</option>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}{data ? ` (${data.counts[k] ?? 0})` : ""}</option>)}
        </Select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? (
        <div className="card"><Empty icon="mail" title="Nothing here">{f.status || f.q ? "No requests match these filters." : "No requests yet. Customers ask for access on the website at /en/customer/request-access."}</Empty></div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Name</th><th>E-mail</th><th>Phone</th><th>Status</th><th>Received</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id} style={r.status === "PENDING" ? { boxShadow: "inset 3px 0 0 var(--color-warning)" } : undefined}>
                    <td>
                      <strong>{r.name}</strong>
                      {r.organization ? <div className="small muted">{r.organization}{r.branch ? ` · ${r.branch}` : ""}</div> : null}
                    </td>
                    <td className="small">
                      <span style={{ whiteSpace: "nowrap" }}>{r.email}</span>
                      {r.emailInUse ? <div className="small" style={{ color: "var(--color-warning-text)" }}>Already has an account</div> : null}
                    </td>
                    <td className="small" style={{ whiteSpace: "nowrap" }}>{r.phone || <span className="muted">—</span>}</td>
                    <td>
                      <StatusBadge status={r.status} />
                      {r.status !== "PENDING" ? (
                        <div className="small muted" style={{ marginTop: 4 }}>
                          {r.customer && r.status === "APPROVED" ? <>{r.customer.name}<br /></> : null}
                          {fmtDate(r.handledAt)}{r.handledBy ? ` · ${r.handledBy}` : ""}
                        </div>
                      ) : null}
                    </td>
                    <td className="small muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(r.createdAt)}</td>
                    <td><button className="btn btn-secondary btn-sm" onClick={() => setOpen(r)} aria-label={`View details of the request from ${r.name}`}>View details</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
      {open ? <RequestDetails req={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} /> : null}
    </>
  );
}

/** The whole request; a new one is approved (after one confirmation) or rejected with a reason that is e-mailed to the person. */
function RequestDetails({ req, onClose, onDone }: { req: AccessRequest; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const pending = req.status === "PENDING";
  const [customers, setCustomers] = useState<{ id: string; name: string }[] | null>(null);
  const [orgId, setOrgId] = useState("");
  useEffect(() => {
    if (!pending) return;
    api<{ items: { id: string; name: string }[] }>("/admin/customers")
      .then((d) => { setCustomers(d.items); if (d.items.length === 1) setOrgId(d.items[0].id); })
      .catch((e) => toast(errorText(e), true));
  }, [pending, toast]);
  const chosen = customers?.find((c) => c.id === orgId);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");

  const approve = async () => {
    if (!chosen) return;
    const ok = await confirm({ title: `Approve the request of ${req.name}?`, message: <>{req.name} gets an account at <strong>{chosen.name}</strong> with access to all its branches, and {req.email} is e-mailed how to sign in.</>, confirmLabel: "Approve", tone: "success" });
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/admin/customer-access-requests/${req.id}/approve`, { method: "POST", body: JSON.stringify({ organizationId: chosen.id }) });
      toast(`Request approved; ${req.name} has been e-mailed`); onDone();
    } catch (e) { toast(errorText(e), true); } finally { setBusy(false); }
  };
  const reject = async () => {
    if (reason.trim().length < 3) { setReasonError("Write why the request is rejected."); return; }
    setReasonError(""); setBusy(true);
    try {
      await api(`/admin/customer-access-requests/${req.id}/reject`, { method: "POST", body: JSON.stringify({ reason: reason.trim() }) });
      toast(`Request rejected; ${req.name} has been e-mailed`); onDone();
    } catch (e) { toast(errorText(e), true); } finally { setBusy(false); }
  };

  const facts: [string, React.ReactNode][] = [
    ["Name", req.name],
    ["E-mail", req.email],
    ["Phone", req.phone || <span className="muted">—</span>],
    ["Received", fmtDate(req.createdAt)],
    ["Status", <StatusBadge key="s" status={req.status} />],
  ];
  // Older requests still carry the organisation and branch the person typed in.
  if (req.organization) facts.splice(0, 0, ["Organisation (as typed)", req.organization]);
  if (req.branch) facts.splice(1, 0, ["Branch (as typed)", req.branch]);
  if (!pending) {
    facts.push([req.status === "APPROVED" ? "Approved" : "Rejected", <>{fmtDate(req.handledAt)}{req.handledBy ? ` by ${req.handledBy}` : ""}</>]);
    if (req.customer) facts.push(["Customer", <a key="c" href={`/admin/customers/${req.customer.id}#accounts`}>{req.customer.name}</a>]);
    if (req.status === "REJECTED" && req.rejectionReason) facts.push(["Reason", <span key="r" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{req.rejectionReason}</span>]);
  }

  const footer = !pending ? <button className="btn btn-secondary" onClick={onClose}>Close</button> : rejecting ? <>
    <button className="btn btn-secondary" disabled={busy} onClick={() => { setRejecting(false); setReasonError(""); }}>Back</button>
    <button className="btn btn-danger" disabled={busy} onClick={reject}>{busy ? "Rejecting…" : "Reject and send e-mail"}</button>
  </> : <>
    <button className="btn btn-secondary" disabled={busy} onClick={() => setRejecting(true)}>Reject</button>
    <button className="btn btn-primary" disabled={busy || req.emailInUse || !chosen} onClick={approve}>{busy ? "Saving…" : "Approve"}</button>
  </>;

  return (
    <Dialog open onClose={onClose} title={`Request from ${req.name}`} wide footer={footer}>
      {req.emailInUse ? <Alert tone="warning">{req.email} already has an account, so this request cannot be approved.</Alert> : null}
      <dl className="inquiry-facts">
        {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <h3 style={{ fontSize: "1rem", margin: "16px 0 6px" }}>Comments</h3>
      {req.message ? <p style={{ whiteSpace: "pre-wrap", margin: 0, overflowWrap: "anywhere" }}>{req.message}</p> : <p className="muted" style={{ margin: 0 }}>No comments.</p>}
      {pending && rejecting ? (
        <div style={{ marginTop: 16 }}>
          <TextField label="Reason for rejection" required multiline rows={4} max={2000} value={reason} onChange={(v) => { setReason(v); if (reasonError) setReasonError(""); }}
            error={reasonError} hint={`Sent to ${req.email} in the rejection e-mail.`} />
        </div>
      ) : pending && !req.emailInUse ? (
        <div style={{ marginTop: 16 }}>
          {customers && customers.length === 0 ? (
            <Alert tone="warning">There are no customers yet. Add the customer under <a href="/admin/customers">Customer portal</a> first, then approve this request.</Alert>
          ) : customers && customers.length > 1 ? (
            // Only asked when there is more than one customer; a single customer is chosen automatically.
            <SelectField label="Customer *" keepOrder value={orgId} onChange={setOrgId} disabled={!customers || busy}
              options={[{ value: "", label: customers ? "Choose the customer…" : "Loading…" }, ...(customers ?? []).map((c) => ({ value: c.id, label: c.name }))]}
              hint="The person gets access to all branches of this customer." />
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}

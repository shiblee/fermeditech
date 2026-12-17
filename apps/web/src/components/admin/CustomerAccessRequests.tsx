"use client";
// A request for customer-portal access from the website form, as opened from Customers: approved (the person gets
// an account) or rejected with a reason that is e-mailed.
import { useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Dialog, fmtDate, TextField, useConfirm, useToast } from "@/components/admin/ui";

export interface AccessRequest {
  id: string; organization: string; branch: string; name: string; email: string; phone: string; message: string; locale: string; status: string;
  createdAt: string; handledAt: string | null; handledBy: string | null; customer: { id: string; name: string } | null; accountId: string | null; emailInUse: boolean; rejectionReason: string;
}

const STATUS: Record<string, { label: string; tone: string }> = {
  PENDING: { label: "New", tone: "warning" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "neutral" },
};
const StatusBadge = ({ status }: { status: string }) => <span className={`badge badge-${STATUS[status]?.tone ?? "neutral"}`}>{STATUS[status]?.label ?? status}</span>;

/** The whole request; a new one is approved (after one confirmation) or rejected with a reason that is e-mailed to the person. */
export function RequestDetails({ req, onClose, onDone }: { req: AccessRequest; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const pending = req.status === "PENDING";
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");

  const approve = async () => {
    const ok = await confirm({ title: `Approve the request of ${req.name}?`, message: <>{req.name} gets a customer portal account, and {req.email} is e-mailed how to create a password.</>, confirmLabel: "Approve", tone: "success" });
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/admin/customer-access-requests/${req.id}/approve`, { method: "POST" });
      toast(`Request approved; ${req.name} has been e-mailed`); onDone();
    } catch (e) { toast(errorText(e), true); } finally { setBusy(false); }
  };
  const reject = async () => {
    if (reason.trim().length < 3) { setReasonError("Write why the request is rejected."); return; }
    setReasonError(""); setBusy(true);
    try {
      await api(`/admin/customer-access-requests/${req.id}/reject`, { method: "POST", body: { reason: reason.trim() } });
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
    if (req.accountId) facts.push(["Account", <a key="a" href={`/admin/customer-accounts/${req.accountId}`}>Open the customer and add repair jobs</a>]);
    if (req.status === "REJECTED" && req.rejectionReason) facts.push(["Reason", <span key="r" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{req.rejectionReason}</span>]);
  }

  const footer = !pending ? <button className="btn btn-secondary" onClick={onClose}>Close</button> : rejecting ? <>
    <button className="btn btn-secondary" disabled={busy} onClick={() => { setRejecting(false); setReasonError(""); }}>Back</button>
    <button className="btn btn-danger" disabled={busy} onClick={reject}>{busy ? "Rejecting…" : "Reject and send e-mail"}</button>
  </> : <>
    <button className="btn btn-secondary" disabled={busy} onClick={() => setRejecting(true)}>Reject</button>
    <button className="btn btn-primary" disabled={busy || req.emailInUse} onClick={approve}>{busy ? "Saving…" : "Approve"}</button>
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
      ) : null}
    </Dialog>
  );
}

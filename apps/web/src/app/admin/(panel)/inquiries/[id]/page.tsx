"use client";
// An inquiry from the website contact form: the message, who sent it, its status and the history of every status change.
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { Icon } from "@/components/Icon";
import { INQUIRY_STATUSES, INQUIRY_STATUS_LABEL, INQUIRY_STATUS_TONE, statusLabel } from "@/lib/inquiry-status";

interface Detail {
  id: string; reference: string; type: string; status: string; subject: string | null; message: string | null; locale: string; source: string; createdAt: string;
  payload: Record<string, string> | null; contact: { name: string; email: string; phone: string | null };
  product: { id: string; name: string } | null;
  history: { id: string; from: string | null; to: string; note: string | null; notified: boolean; at: string; by: string | null }[];
}

const NOTE_MAX = 2000;

export default function InquiryDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const r = await api<Detail>(`/admin/inquiries/${id}`);
    setD(r); setTo(r.status);
  }, [id]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);

  if (!d) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={6} />;
  const p = d.payload ?? {};
  const name = p.name || d.contact.name;
  const phone = p.phone || d.contact.phone || "";

  const canChange = can("inquiries.edit");
  const changed = to !== d.status;
  const canSave = canChange && !saving && (changed || note.trim().length > 0);
  const save = async () => {
    setSaving(true); setError("");
    try {
      await api(`/admin/inquiries/${id}/status`, { method: "PUT", body: { status: to, note: note.trim(), notifyCustomer: notify } });
      toast(`${changed ? `Status set to ${statusLabel(to)}` : "Note saved"}${notify ? " · e-mail sent to the sender" : ""}`);
      setNote(""); setNotify(false);
      await load();
    } catch (e) { setError(errorText(e)); } finally { setSaving(false); }
  };

  const rows: [string, React.ReactNode][] = [
    ["Name", name || "—"],
    ["E-mail", <a key="e" href={`mailto:${d.contact.email}`}>{d.contact.email}</a>],
    ["Phone", phone ? <a key="p" href={`tel:${phone.replace(/[^+0-9]/g, "")}`}>{phone}</a> : "—"],
    ...(p.organization ? [["Organization", p.organization] as [string, React.ReactNode]] : []),
    ...(p.address || p.postalCode ? [["Address", [p.address, p.postalCode].filter(Boolean).join(", ")] as [string, React.ReactNode]] : []),
    ...(d.product ? [["Product", <a key="pr" href={`/admin/products/${d.product.id}`}>{d.product.name}</a>] as [string, React.ReactNode]] : []),
    ["Language", d.locale.toUpperCase()],
    ["Received", fmtDate(d.createdAt)],
  ];

  return (
    <>
      <div className="page-header">
        <div>
          <p className="small">{d.type === "CONSULTATION" ? <a href="/admin/advice">← Tailored advice</a> : <a href="/admin/inquiries">← All contact messages</a>}</p>
          <h1><span className="mono">{d.reference}</span> · {d.subject}</h1>
        </div>
        <span className={`badge badge-${INQUIRY_STATUS_TONE[d.status] ?? "neutral"}`} style={{ fontSize: ".9375rem" }}>{INQUIRY_STATUS_LABEL[d.status] ?? d.status}</span>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="split">
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <section className="card">
            <h2>Message</h2>
            <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{d.message}</p>
          </section>
          <StatusHistory d={d} />
        </div>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          {canChange ? (
            <section className="card" aria-labelledby="change-status">
              <h2 id="change-status">Change status</h2>
              <SelectField label="Status" value={to} onChange={setTo} keepOrder
                options={INQUIRY_STATUSES.map((s) => ({ value: s, label: `${INQUIRY_STATUS_LABEL[s]}${s === d.status ? " (current)" : ""}` }))} />
              <TextField label="Note (optional)" value={note} onChange={setNote} multiline rows={3} max={NOTE_MAX}
                placeholder={changed ? `Why it is now ${statusLabel(to).toLowerCase()}…` : "Add a note to the history…"} />
              <Checkbox label="Send this update to the sender by e-mail" checked={notify} onChange={setNotify}
                hint={notify ? `${d.contact.email} receives the new status${note.trim() ? " and your note" : ""}.` : "Otherwise it is only saved in the history."} />
              <button className="btn btn-primary" style={{ width: "100%", marginTop: 12 }} disabled={!canSave} onClick={() => void save()}>
                {saving ? "Saving…" : changed ? `Set to ${statusLabel(to)}${notify ? " and e-mail" : ""}` : notify ? "Save note and e-mail" : "Save note"}
              </button>
            </section>
          ) : null}
          <section className="card">
            <h2>From</h2>
            <dl className="inquiry-facts">
              {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}

const ago = (iso: string) => {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const [n, u] = s < 3600 ? [Math.floor(s / 60), "minute"] : s < 86400 ? [Math.floor(s / 3600), "hour"] : s < 2592000 ? [Math.floor(s / 86400), "day"] : [Math.floor(s / 2592000), "month"];
  return `${n} ${u}${n === 1 ? "" : "s"} ago`;
};
const span = (fromIso: string, toIso: string) => {
  const m = Math.max(0, Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000));
  if (m < 1) return "less than a minute";
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};
const initials = (name: string) => name.split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
const Badge = ({ status }: { status: string }) => <span className={`badge badge-${INQUIRY_STATUS_TONE[status] ?? "neutral"}`}>{statusLabel(status)}</span>;

/** Every status change and note, newest first, ending with the moment the message arrived. */
function StatusHistory({ d }: { d: Detail }) {
  const changes = [...d.history].reverse();
  const total = changes.length + 1;
  return (
    <section className="card" aria-labelledby="status-history">
      <div className="status-log-head">
        <h2 id="status-history">Status history</h2>
        <span className="muted small">{total} entr{total === 1 ? "y" : "ies"}</span>
      </div>
      <ol className="status-log">
        {changes.map((h, i) => {
          const previousAt = changes[i + 1]?.at ?? d.createdAt;
          const noteOnly = h.from === h.to;
          return (
            <li key={h.id} data-tone={noteOnly ? "neutral" : INQUIRY_STATUS_TONE[h.to] ?? "neutral"}>
              <span className="status-log-dot" aria-hidden="true">{noteOnly ? "✎" : h.by ? initials(h.by) : "?"}</span>
              <div className="status-log-body">
                <div className="status-log-change">
                  {noteOnly ? <strong className="small">Note added</strong>
                    : <>{h.from ? <><Badge status={h.from} /><span className="status-log-arrow" aria-label="changed to">→</span></> : null}<Badge status={h.to} /></>}
                  {h.notified ? <span className="badge badge-success svc-mailed"><Icon name="mail" /> E-mailed to sender</span> : null}
                </div>
                {h.note ? <p className="svc-note">{h.note}</p> : null}
                <div className="small">
                  {h.by ? <>By <strong>{h.by}</strong></> : "By the system"}
                  {!noteOnly && h.from ? <span className="muted"> · was {statusLabel(h.from)} for {span(previousAt, h.at)}</span> : null}
                </div>
                <time className="small muted" dateTime={h.at} title={fmtDate(h.at)}>{ago(h.at)} · {fmtDate(h.at)}</time>
              </div>
            </li>
          );
        })}
        <li data-tone="info" className="status-log-start">
          <span className="status-log-dot" aria-hidden="true">✉</span>
          <div className="status-log-body">
            <div className="status-log-change"><Badge status="NEW" /><strong className="small">Message received</strong></div>
            <div className="small">Sent through the contact form</div>
            <time className="small muted" dateTime={d.createdAt} title={fmtDate(d.createdAt)}>{ago(d.createdAt)} · {fmtDate(d.createdAt)}</time>
          </div>
        </li>
      </ol>
    </section>
  );
}

"use client";
// A service request or breakdown: what was asked, who asked it, its status and the history of every status change.
import { use, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Checkbox, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { SERVICE_STATUS_LABEL, SERVICE_STATUS_TONE, SERVICE_TYPE_LABEL } from "@/components/admin/service-labels";
import { Icon } from "@/components/Icon";

interface Detail {
  id: string; reference: string; type: string; status: string; priority: string; createdAt: string; preferredDate: string | null;
  issueDescription: string; manufacturerName: string | null; modelName: string | null; serialNumber: string | null;
  serviceLocation: Record<string, string> | null;
  contact: { name: string; email: string; phone: string | null };
  statuses: string[]; canChange: boolean;
  statusHistory: { id: string; fromStatus: string | null; toStatus: string; note: string | null; notified: boolean; actor: string | null; createdAt: string }[];
}

const NOTE_MAX = 2000;
const label = (s: string) => SERVICE_STATUS_LABEL[s] ?? s.toLowerCase().replace(/_/g, " ");
const tone = (s: string) => SERVICE_STATUS_TONE[s] ?? "neutral";
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—");

export default function ServiceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(false);
  const [saving, setSaving] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  const load = useCallback(async () => {
    const r = await api<Detail>(`/admin/service-requests/${id}`);
    setD(r); setTo(r.status);
  }, [id]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);
  // Breakdowns live in their own section: a link to /admin/service/<id> (older links) moves there.
  useEffect(() => {
    if (d?.type === "BREAKDOWN" && pathname.startsWith("/admin/service/")) router.replace(`/admin/breakdowns/${d.id}`);
  }, [d, pathname, router]);
  if (!d) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={10} />;

  const changed = to !== d.status;
  const canSave = d.canChange && !saving && (changed || note.trim().length > 0);
  const save = async () => {
    setSaving(true); setError("");
    try {
      await api(`/admin/service-requests/${id}/transition`, { body: { to, note: note.trim(), notifyCustomer: notify } });
      toast(`${changed ? `Status set to ${label(to)}` : "Note saved"}${notify ? " · e-mail sent to the customer" : ""}`);
      setNote(""); setNotify(false);
      await load();
    } catch (e) { setError(errorText(e)); } finally { setSaving(false); }
  };

  const loc = d.serviceLocation ?? {};
  const address = [loc.street, [loc.postalCode, loc.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const phone = loc.phone || d.contact.phone || "";
  const device = [d.manufacturerName, d.modelName].filter(Boolean).join(" ") || "—";
  const serial = d.serialNumber;

  return (
    <>
      <div className="page-header">
        <div>
          <p className="small">{d.type === "BREAKDOWN" ? <a href="/admin/breakdowns">← Breakdowns</a> : <a href="/admin/service">← Maintenance and repair</a>}</p>
          <h1><span className="mono">{d.reference}</span> · {SERVICE_TYPE_LABEL[d.type] ?? d.type}</h1>
          <p className="muted small" style={{ margin: 0 }}>Received {fmtDate(d.createdAt)}{d.priority === "URGENT" || d.priority === "HIGH" ? <> · <span className={`badge badge-${d.priority === "URGENT" ? "danger" : "warning"}`}>{d.priority === "URGENT" ? "Urgent" : "High priority"}</span></> : null}</p>
        </div>
        <span className={`badge badge-${tone(d.status)}`} style={{ fontSize: ".9375rem" }}>{label(d.status)}</span>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <div className="split">
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <section className="card">
            <h2>What needs to be done</h2>
            <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{d.issueDescription}</p>
            <dl className="inquiry-facts" style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--color-border)" }}>
              <div><dt>Equipment</dt><dd>{device}</dd></div>
              {serial ? <div><dt>Serial no.</dt><dd className="mono">{serial}</dd></div> : null}
              {d.preferredDate ? <div><dt>Preferred</dt><dd>{day(d.preferredDate)}</dd></div> : null}
            </dl>
          </section>
          <History d={d} />
        </div>

        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          {d.canChange ? (
            <section className="card" aria-labelledby="change-status">
              <h2 id="change-status">Change status</h2>
              <SelectField label="Status" value={to} onChange={setTo} keepOrder
                options={d.statuses.map((s) => ({ value: s, label: `${label(s)}${s === d.status ? " (current)" : ""}` }))} />
              <TextField label="Note (optional)" value={note} onChange={setNote} multiline rows={3} max={NOTE_MAX}
                placeholder={changed ? `Why it is now ${label(to).toLowerCase()}…` : "Add a note to the history…"} />
              <Checkbox label="Send this update to the customer by e-mail" checked={notify} onChange={setNotify}
                hint={notify ? `${d.contact.email} receives the new status${note.trim() ? " and your note" : ""}.` : "Otherwise it is only saved in the history."} />
              <button className="btn btn-primary" style={{ width: "100%", marginTop: 12 }} disabled={!canSave} onClick={() => void save()}>
                {saving ? "Saving…" : changed ? `Set to ${label(to)}${notify ? " and e-mail" : ""}` : notify ? "Save note and e-mail" : "Save note"}
              </button>
            </section>
          ) : null}
          <section className="card">
            <h2>Customer</h2>
            <dl className="inquiry-facts">
              <div><dt>Name</dt><dd>{d.contact.name}</dd></div>
              <div><dt>E-mail</dt><dd><a href={`mailto:${d.contact.email}`}>{d.contact.email}</a></dd></div>
              <div><dt>Phone</dt><dd>{phone ? <a href={`tel:${phone.replace(/[^+0-9]/g, "")}`}>{phone}</a> : "—"}</dd></div>
              {address ? <div><dt>Address</dt><dd>{address}</dd></div> : null}
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}

/** Every status change and note, newest first. */
function History({ d }: { d: Detail }) {
  const items = d.statusHistory;
  return (
    <section className="card" aria-labelledby="status-history">
      <div className="status-log-head">
        <h2 id="status-history">Status history</h2>
        <span className="muted small">{items.length} entr{items.length === 1 ? "y" : "ies"}</span>
      </div>
      <ol className="status-log">
        {items.map((h, i) => {
          const previousAt = items[i + 1]?.createdAt;
          const first = !h.fromStatus;
          const noteOnly = h.fromStatus === h.toStatus;
          return (
            <li key={h.id} data-tone={noteOnly ? "neutral" : tone(h.toStatus)} className={first ? "status-log-start" : undefined}>
              <span className="status-log-dot" aria-hidden="true">{first ? "✉" : noteOnly ? "✎" : h.actor ? initials(h.actor) : "?"}</span>
              <div className="status-log-body">
                <div className="status-log-change">
                  {first ? <><Badge status={h.toStatus} /><strong className="small">Request received</strong></>
                    : noteOnly ? <strong className="small">Note added</strong>
                    : <><Badge status={h.fromStatus!} /><span className="status-log-arrow" aria-label="changed to">→</span><Badge status={h.toStatus} /></>}
                  {h.notified && !first ? <span className="badge badge-success svc-mailed"><Icon name="mail" /> E-mailed to customer</span> : null}
                </div>
                {h.note ? <p className="svc-note">{h.note}</p> : null}
                <div className="small">
                  {h.actor ? <>By <strong>{h.actor}</strong></> : first ? "Sent by the customer" : "By the system"}
                  {!first && !noteOnly && previousAt ? <span className="muted"> · was {label(h.fromStatus!)} for {span(previousAt, h.createdAt)}</span> : null}
                </div>
                <time className="small muted" dateTime={h.createdAt} title={fmtDate(h.createdAt)}>{ago(h.createdAt)} · {fmtDate(h.createdAt)}</time>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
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
const initials = (name: string) => name.replace(/\(.*\)/, "").trim().split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
const Badge = ({ status }: { status: string }) => <span className={`badge badge-${tone(status)}`}>{label(status)}</span>;

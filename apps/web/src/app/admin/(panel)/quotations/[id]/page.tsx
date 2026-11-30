"use client";
import { use, useCallback, useEffect, useState } from "react";
import { computeTotals } from "@fermeditech/shared";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Checkbox, Dialog, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { QUOTE_STATUS_LABEL, QUOTE_STATUS_TONE, SOURCE_LABEL, UNIT_LABEL } from "@/components/admin/quote-labels";
import { eur, SERVICE_STATUS_LABEL } from "@/components/admin/service-labels";
import { ProductPicker } from "@/components/admin/ProductPicker";
import { Icon } from "@/components/Icon";

interface Line { productId: string | null; description: string; quantity: number; unitPriceCents: number; vatRateBp: number; discountBp: number; unit: string }
interface Q {
  id: string; reference: string; version: number; title: string; introText: string | null; internalNote: string | null; status: string; sourceType: string; locale: string;
  validUntil: string; sentAt: string | null; decidedAt: string | null; decisionName: string | null; decisionNote: string | null; createdAt: string; expired: boolean;
  items: Line[]; customer: { id: string; name: string; email: string; phone: string | null; userId: string | null };
  createdByName: string | null; approvedByName: string | null; publicUrl: string | null;
  versions: { id: string; reference: string; version: number; status: string }[]; source: { id: string; reference: string; status: string } | null;
  can: { edit: boolean; approve: boolean; transition: boolean };
}
const ACTIONS: Record<string, string> = { PENDING_APPROVAL: "Submit for approval", DRAFT: "Back to draft", SENT: "Approve & send", ACCEPTED: "Customer accepted (by phone/e-mail)", DECLINED: "Customer declined", REVISED: "Revise (new version)" };
const NEXT: Record<string, string[]> = { DRAFT: ["PENDING_APPROVAL"], PENDING_APPROVAL: ["SENT", "DRAFT"], SENT: ["ACCEPTED", "DECLINED", "REVISED"] };

export default function QuotationEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const [q, setQ] = useState<Q | null>(null);
  const [rates, setRates] = useState<{ label: string; bp: number }[]>([]);
  const [defaultVat, setDefaultVat] = useState(2100);
  const [f, setF] = useState<{ title: string; introText: string; internalNote: string; validUntil: string; locale: string; items: Line[] } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [action, setAction] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [picking, setPicking] = useState(false);

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([api<Q>(`/admin/quotations/${id}`), api("/admin/quotations/settings")]);
    setQ(r); setRates(s.vatRates); setDefaultVat(s.defaultVatBp);
    setF({ title: r.title, introText: r.introText ?? "", internalNote: r.internalNote ?? "", validUntil: r.validUntil.slice(0, 10), locale: r.locale, items: r.items.map(({ productId, description, quantity, unitPriceCents, vatRateBp, discountBp, unit }) => ({ productId, description, quantity, unitPriceCents, vatRateBp, discountBp, unit })) });
    setDirty(false);
  }, [id]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);
  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  if (!q || !f) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={10} />;

  const edit = q.can.edit;
  const set = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setDirty(true); };
  const setLine = (i: number, p: Partial<Line>) => set({ items: f.items.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const totals = computeTotals(f.items);
  const save = async () => {
    setError("");
    try { await api(`/admin/quotations/${id}`, { method: "PUT", body: f }); toast("Saved"); await load(); return true; } catch (e) { setError(errorText(e)); return false; }
  };
  const next = (NEXT[q.status] ?? []).filter((s) => (s === "SENT" ? q.can.approve : s === "PENDING_APPROVAL" ? q.can.edit || q.can.transition : q.can.transition));

  return (
    <>
      <div className="page-header">
        <div>
          <p className="small"><a href="/admin/quotations">← Quotations</a></p>
          <h1><span className="mono">{q.reference}</span>{q.title ? ` · ${q.title}` : ""}</h1>
          <p>{SOURCE_LABEL[q.sourceType]} for <a href={`/admin/customers/${q.customer.id}`}>{q.customer.name}</a>{q.source ? <> · service request <a href={`/admin/service/${q.source.id}`} className="mono">{q.source.reference}</a> ({SERVICE_STATUS_LABEL[q.source.status] ?? q.source.status})</> : null} · created {fmtDate(q.createdAt)}{q.createdByName ? ` by ${q.createdByName}` : ""}</p>
        </div>
        <div className="btn-row">
          <span className={`badge badge-${QUOTE_STATUS_TONE[q.status]}`} style={{ fontSize: ".9375rem" }}>{QUOTE_STATUS_LABEL[q.status]}</span>
          <a className="btn btn-secondary" href={`/api/admin/quotations/${id}/pdf`} target="_blank" rel="noopener"><Icon name="printer" />{q.status === "DRAFT" || q.status === "PENDING_APPROVAL" ? "Preview PDF" : "PDF"}</a>
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {q.status === "SENT" && q.expired ? <Alert tone="warning">The validity date has passed; it will be marked expired. Revise it to send a new version.</Alert> : null}
      {q.decidedAt ? <Alert tone={q.status === "ACCEPTED" ? "success" : "warning"}>{QUOTE_STATUS_LABEL[q.status]} on {fmtDate(q.decidedAt)} by <strong>{q.decisionName}</strong>{q.decisionNote ? `: “${q.decisionNote}”` : ""}</Alert> : null}

      <div className="split">
        <div>
          <section className="card">
            <h2>Lines</h2>
            <div className="table-wrap" style={{ border: 0 }}>
              <table className="data">
                <thead><tr><th>Description</th><th style={{ width: 80 }}>Qty</th><th style={{ width: 90 }}>Unit</th><th style={{ width: 120 }}>Price (€)</th><th style={{ width: 90 }}>Discount %</th><th style={{ width: 110 }}>VAT</th><th style={{ width: 110, textAlign: "right" }}>Net</th>{edit ? <th /> : null}</tr></thead>
                <tbody>
                  {f.items.map((l, i) => {
                    const net = l.quantity * l.unitPriceCents - Math.round((l.quantity * l.unitPriceCents * l.discountBp) / 10_000);
                    return (
                      <tr key={i}>
                        <td>{edit ? <textarea aria-label={`Description line ${i + 1}`} rows={2} style={{ minHeight: 42 }} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} /> : <span style={{ whiteSpace: "pre-wrap" }}>{l.description}</span>}</td>
                        <td>{edit ? <input type="number" aria-label="Quantity" min={1} value={l.quantity} onChange={(e) => setLine(i, { quantity: Math.max(1, Math.round(Number(e.target.value))) })} /> : l.quantity}</td>
                        <td>{edit ? <select aria-label="Unit" value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })}>{Object.entries(UNIT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select> : UNIT_LABEL[l.unit]}</td>
                        <td>{edit ? <input type="number" aria-label="Unit price in euros" min={0} step="0.01" value={l.unitPriceCents / 100} onChange={(e) => setLine(i, { unitPriceCents: Math.max(0, Math.round(Number(e.target.value) * 100)) })} /> : eur(l.unitPriceCents)}</td>
                        <td>{edit ? <input type="number" aria-label="Discount percentage" min={0} max={100} step="0.5" value={l.discountBp / 100} onChange={(e) => setLine(i, { discountBp: Math.min(10_000, Math.max(0, Math.round(Number(e.target.value) * 100))) })} /> : l.discountBp ? `${l.discountBp / 100}%` : "—"}</td>
                        <td>{edit ? <select aria-label="VAT rate" value={l.vatRateBp} onChange={(e) => setLine(i, { vatRateBp: Number(e.target.value) })}>{rates.map((r) => <option key={r.bp} value={r.bp}>{r.label}</option>)}</select> : `${l.vatRateBp / 100}%`}</td>
                        <td className="mono" style={{ textAlign: "right" }}>{eur(net)}</td>
                        {edit ? <td><button type="button" className="btn btn-ghost btn-icon" aria-label={`Remove line ${i + 1}`} onClick={() => set({ items: f.items.filter((_, j) => j !== i) })}><Icon name="close" /></button></td> : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {edit ? (
              <div className="btn-row" style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => set({ items: [...f.items, { productId: null, description: "", quantity: 1, unitPriceCents: 0, vatRateBp: defaultVat, discountBp: 0, unit: "PIECE" }] })}><Icon name="plus" />Add line</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicking(true)}><Icon name="cart" />Add catalogue product</button>
              </div>
            ) : null}
            <div style={{ marginLeft: "auto", maxWidth: 360, marginTop: 20 }}>
              <table className="data"><tbody>
                <tr><td>Subtotal excl. VAT</td><td className="mono" style={{ textAlign: "right" }}>{eur(totals.subtotalCents)}</td></tr>
                {totals.discountCents ? <tr><td className="muted small">incl. discount</td><td className="mono muted small" style={{ textAlign: "right" }}>−{eur(totals.discountCents)}</td></tr> : null}
                {totals.vatByRate.map((r) => <tr key={r.bp}><td>VAT {r.bp / 100}% over {eur(r.base)}</td><td className="mono" style={{ textAlign: "right" }}>{eur(r.vat)}</td></tr>)}
                <tr><th scope="row" style={{ fontSize: "1rem", textTransform: "none", letterSpacing: 0, color: "var(--color-navy)" }}>Total incl. VAT</th><td className="mono" style={{ textAlign: "right", fontWeight: 800, fontSize: "1.0625rem" }}>{eur(totals.totalCents)}</td></tr>
              </tbody></table>
            </div>
          </section>

          <section className="card">
            <h2>Text</h2>
            <fieldset disabled={!edit} style={{ border: 0, padding: 0, margin: 0 }}>
              <TextField label="Title" value={f.title} onChange={(title) => set({ title })} max={160} />
              <TextField label="Introduction (on the quotation)" value={f.introText} onChange={(introText) => set({ introText })} multiline rows={3} max={3000} />
              <div className="grid grid-2" style={{ gap: "0 16px" }}>
                <div className="field"><label htmlFor="vu">Valid until</label><input id="vu" type="date" value={f.validUntil} onChange={(e) => set({ validUntil: e.target.value })} /></div>
                <SelectField label="Language of the quotation" value={f.locale} onChange={(locale) => set({ locale })} options={[{ value: "nl", label: "Dutch" }, { value: "en", label: "English" }]} />
              </div>
              <TextField label="Internal note (never shown to the customer)" value={f.internalNote} onChange={(internalNote) => set({ internalNote })} multiline rows={2} max={3000} />
            </fieldset>
            {edit ? <button className="btn btn-primary" disabled={!dirty} onClick={() => void save()}>{dirty ? "Save changes" : "Saved"}</button> : <p className="small muted">Sent quotations cannot be changed. Use “Revise” to create a new version.</p>}
          </section>
        </div>

        <aside>
          {next.length ? (
            <section className="card">
              <h2>Next step</h2>
              <div style={{ display: "grid", gap: 8 }}>
                {next.map((s) => <button key={s} className={`btn ${s === "SENT" ? "btn-success" : s === "DECLINED" ? "btn-danger" : "btn-secondary"}`} onClick={async () => {
                  if (dirty && !(await save())) return;
                  setNote(""); setSendEmail(true); setAction(s);
                }}>{ACTIONS[s]}</button>)}
              </div>
              {q.status === "PENDING_APPROVAL" && !q.can.approve ? <p className="small muted" style={{ marginTop: 8 }}>A colleague with approval rights sends it.</p> : null}
            </section>
          ) : null}
          <section className="card">
            <h2>Customer</h2>
            <p className="small"><strong>{q.customer.name}</strong><br /><a href={`mailto:${q.customer.email}?subject=${encodeURIComponent(q.reference)}`}>{q.customer.email}</a>{q.customer.phone ? <><br /><a href={`tel:${q.customer.phone}`}>{q.customer.phone}</a></> : null}</p>
            {q.publicUrl ? (
              <>
                <p className="small muted">Customers {q.customer.userId ? "see it in the portal and " : ""}can open it with this personal link:</p>
                <button className="btn btn-ghost btn-sm" onClick={() => { void navigator.clipboard.writeText(q.publicUrl!); toast("Link copied"); }}><Icon name="clipboard" />Copy customer link</button>
              </>
            ) : null}
          </section>
          <section className="card">
            <h2>History</h2>
            <ul className="small" style={{ paddingLeft: 18, margin: 0 }}>
              <li>Created {fmtDate(q.createdAt)}{q.createdByName ? ` by ${q.createdByName}` : ""}</li>
              {q.sentAt ? <li>Approved and sent {fmtDate(q.sentAt)}{q.approvedByName ? ` by ${q.approvedByName}` : ""}</li> : null}
              {q.decidedAt ? <li>{QUOTE_STATUS_LABEL[q.status]} {fmtDate(q.decidedAt)}</li> : null}
            </ul>
            {q.versions.length > 1 ? (
              <>
                <h3 style={{ marginTop: 12 }}>Versions</h3>
                <ul style={{ paddingLeft: 18, margin: 0 }}>{q.versions.map((v) => <li key={v.id} className="small">{v.id === q.id ? <strong>v{v.version}</strong> : <a href={`/admin/quotations/${v.id}`}>v{v.version}</a>} · {QUOTE_STATUS_LABEL[v.status]}</li>)}</ul>
              </>
            ) : null}
          </section>
        </aside>
      </div>

      <Dialog open={Boolean(action)} onClose={() => setAction(null)} title={action ? ACTIONS[action]! : ""}
        footer={<><button className="btn btn-secondary" onClick={() => setAction(null)}>Cancel</button><button className="btn btn-primary" onClick={async () => {
          try {
            const r = await api<{ id?: string }>(`/admin/quotations/${id}/transition`, { body: { to: action, note, sendEmail } });
            toast("Done"); setAction(null);
            if (r.id && r.id !== id) location.href = `/admin/quotations/${r.id}`; else await load();
          } catch (e) { toast(errorText(e), true); }
        }}>Confirm</button></>}>
        {action === "SENT" ? (
          <>
            <p>Total <strong>{eur(totals.totalCents)}</strong> incl. VAT, valid until {new Date(f.validUntil).toLocaleDateString("en-GB")}. The PDF is frozen and can no longer be changed.</p>
            <Checkbox label={`E-mail it to ${q.customer.email} (${q.locale.toUpperCase()})`} checked={sendEmail} onChange={setSendEmail} />
          </>
        ) : null}
        {action === "REVISED" ? <p>The sent version stays on record and its customer link stops working. A new draft version is created with the same lines.</p> : null}
        {action === "ACCEPTED" || action === "DECLINED" ? <TextField label="How did the customer let you know?" value={note} onChange={setNote} required multiline rows={2} placeholder="e.g. by phone with J. Jansen on 3 December" /> : null}
      </Dialog>

      {picking ? (
        <Dialog open onClose={() => setPicking(false)} title="Add catalogue product">
          <ProductPicker label="Product" value={[]} max={1} onChange={(ids: string[]) => {
            const pid = ids[ids.length - 1];
            if (!pid) return;
            api(`/admin/products/${pid}`).then((p) => {
              const tr = (p.translations ?? {}) as Record<string, { name?: string } | null>;
              const name = tr[f.locale]?.name ?? tr.nl?.name ?? Object.values(tr).find((t) => t?.name)?.name ?? "Product";
              set({ items: [...f.items, { productId: pid, description: name, quantity: 1, unitPriceCents: 0, vatRateBp: defaultVat, discountBp: 0, unit: q.sourceType === "RENTAL" ? "WEEK" : "PIECE" }] });
              setPicking(false);
            });
          }} />
        </Dialog>
      ) : null}
    </>
  );
}

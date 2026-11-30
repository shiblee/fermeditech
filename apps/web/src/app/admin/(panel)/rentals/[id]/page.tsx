"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { RENTAL_ACTION, RENTAL_STATUS_LABEL, RENTAL_STATUS_TONE } from "@/components/admin/rental-labels";
import { QUOTE_STATUS_LABEL } from "@/components/admin/quote-labels";
import { eur } from "@/components/admin/service-labels";
import { NewQuotationDialog } from "@/components/admin/NewQuotationDialog";
import { Icon } from "@/components/Icon";

interface Item { id: string; productId: string; product: string; unitId: string | null; rateCents: number | null; ratePeriod: string | null; unit: { id: string; serialNumber: string; condition: string } | null; returned: { returnedAt: string; inspection: { ok: boolean; notes: string } | null; damage: string | null } | null }
interface B {
  id: string; reference: string; status: string; startsAt: string; lastDay: string; endsAt: string; deliveryMethod: string; depositCents: number | null; locale: string; source: string;
  deliveryAddress: Record<string, string> | null; customerNotes: string | null; internalNotes: string | null; createdAt: string;
  customer: { id: string; name: string; email: string; phone: string | null; userId: string | null };
  items: Item[]; next: string[]; canEdit: boolean;
  quotations: { id: string; reference: string; status: string; totalCents: number; version: number }[];
  history: { id: string; fromStatus: string | null; toStatus: string; note: string | null; isInternal: boolean; actor: string; createdAt: string }[];
}
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

export default function RentalDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [b, setB] = useState<B | null>(null);
  const [error, setError] = useState("");
  const [units, setUnits] = useState<Record<string, { id: string; serialNumber: string; warehouse: string | null }[]>>({});
  const [action, setAction] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(false);
  const [newEnd, setNewEnd] = useState("");
  const [inspection, setInspection] = useState<Record<string, { ok: boolean; notes: string }>>({});
  const [quoting, setQuoting] = useState(false);
  const [edit, setEdit] = useState<{ startsAt: string; endsAt: string; deliveryMethod: string; deposit: string; internalNotes: string } | null>(null);

  const load = useCallback(async () => {
    const r = await api<B>(`/admin/rentals/${id}`);
    setB(r);
    if (["REQUESTED", "QUOTED"].includes(r.status)) {
      const lists = await Promise.all(r.items.map((i) => api(`/admin/rentals/${id}/items/${i.id}/units`).then((x) => [i.id, x.items] as const)));
      setUnits(Object.fromEntries(lists));
    }
  }, [id]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);
  if (!b) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={10} />;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setError("");
    try { await fn(); toast(ok); await load(); return true; } catch (e) { setError(errorText(e)); toast(errorText(e), true); return false; }
  };
  const pre = ["REQUESTED", "QUOTED"].includes(b.status);
  const addr = b.deliveryAddress ?? {};
  const allocated = b.items.every((i) => i.unitId);
  const returnedUnits = b.items.filter((i) => i.returned);

  return (
    <>
      <div className="page-header">
        <div>
          <p className="small"><a href="/admin/rentals">← Rentals</a></p>
          <h1><span className="mono">{b.reference}</span> · {b.customer.name}</h1>
          <p><strong>{day(b.startsAt)} – {day(b.lastDay)}</strong> · {b.deliveryMethod === "DELIVERY" ? "Delivery" : "Pick-up"} · via {b.source} · received {fmtDate(b.createdAt)}</p>
        </div>
        <span className={`badge badge-${RENTAL_STATUS_TONE[b.status]}`} style={{ fontSize: ".9375rem" }}>{RENTAL_STATUS_LABEL[b.status]}</span>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {pre && !allocated ? <Alert tone="info">Allocate a unit to every item, then confirm. Confirming reserves the units for the period; a unit can never be booked twice.</Alert> : null}

      <div className="split">
        <div>
          <section className="card">
            <h2>Equipment</h2>
            <table className="data">
              <thead><tr><th>Product</th><th>Unit</th><th>Rate</th>{returnedUnits.length ? <th>Return</th> : null}</tr></thead>
              <tbody>{b.items.map((i) => (
                <tr key={i.id}>
                  <td>{i.product}</td>
                  <td>
                    {pre && b.canEdit ? (
                      <select aria-label={`Unit for ${i.product}`} value={i.unitId ?? ""} onChange={(e) => run(() => api(`/admin/rentals/${id}/items/${i.id}/unit`, { method: "PUT", body: { unitId: e.target.value || null } }), "Unit allocated")}>
                        <option value="">{(units[i.id] ?? []).length || i.unitId ? "Choose a unit…" : "No unit free for this period"}</option>
                        {i.unit && !(units[i.id] ?? []).some((u) => u.id === i.unitId) ? <option value={i.unit.id}>{i.unit.serialNumber}</option> : null}
                        {(units[i.id] ?? []).map((u) => <option key={u.id} value={u.id}>{u.serialNumber}{u.warehouse ? ` · ${u.warehouse}` : ""}</option>)}
                      </select>
                    ) : i.unit ? <span className="mono">{i.unit.serialNumber}</span> : <span className="muted">—</span>}
                  </td>
                  <td className="small">{i.rateCents !== null ? `${eur(i.rateCents)} / ${(i.ratePeriod ?? "").toLowerCase()}` : <span className="muted">see quotation</span>}</td>
                  {returnedUnits.length ? <td className="small">{i.returned ? <>{fmtDate(i.returned.returnedAt)}{i.returned.inspection ? <div><span className={`badge badge-${i.returned.inspection.ok ? "success" : "danger"}`}>{i.returned.inspection.ok ? "OK" : "damaged"}</span> {i.returned.inspection.notes}</div> : <div className="muted">awaiting inspection</div>}</> : "—"}</td> : null}
                </tr>
              ))}</tbody>
            </table>
          </section>

          <section className="card">
            <div className="card-head"><h2>Details</h2>{b.canEdit && !edit ? <button className="btn btn-secondary btn-sm" onClick={() => setEdit({ startsAt: b.startsAt.slice(0, 10), endsAt: b.lastDay.slice(0, 10), deliveryMethod: b.deliveryMethod, deposit: b.depositCents !== null ? String(b.depositCents / 100) : "", internalNotes: b.internalNotes ?? "" })}><Icon name="edit" />Edit</button> : null}</div>
            {edit ? (
              <>
                <div className="grid grid-3" style={{ gap: "0 16px" }}>
                  <div className="field"><label htmlFor="es">From</label><input id="es" type="date" disabled={!pre} value={edit.startsAt} onChange={(e) => setEdit({ ...edit, startsAt: e.target.value })} /></div>
                  <div className="field"><label htmlFor="ee">Until (inclusive)</label><input id="ee" type="date" disabled={!pre} value={edit.endsAt} onChange={(e) => setEdit({ ...edit, endsAt: e.target.value })} /><span className="hint">{pre ? "Changing dates releases allocated units." : "Use “Extend” for a confirmed rental."}</span></div>
                  <SelectField label="Delivery" value={edit.deliveryMethod} onChange={(deliveryMethod) => setEdit({ ...edit, deliveryMethod })} options={[{ value: "DELIVERY", label: "Delivery" }, { value: "PICKUP", label: "Pick-up" }]} />
                </div>
                <TextField label="Deposit (€)" type="number" value={edit.deposit} onChange={(deposit) => setEdit({ ...edit, deposit })} />
                <TextField label="Internal notes" value={edit.internalNotes} onChange={(internalNotes) => setEdit({ ...edit, internalNotes })} multiline rows={3} />
                <div className="btn-row">
                  <button className="btn btn-primary" onClick={async () => { if (await run(() => api(`/admin/rentals/${id}`, { method: "PUT", body: { startsAt: edit.startsAt, endsAt: edit.endsAt, deliveryMethod: edit.deliveryMethod, depositCents: edit.deposit ? Math.round(Number(edit.deposit) * 100) : null, deliveryAddress: b.deliveryAddress, internalNotes: edit.internalNotes } }), "Saved")) setEdit(null); }}>Save</button>
                  <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
                </div>
              </>
            ) : (
              <table className="data"><tbody>
                <tr><th scope="row" style={{ width: 200 }}>Delivery address</th><td>{b.deliveryMethod === "DELIVERY" ? <>{addr.name}{addr.organization ? `, ${addr.organization}` : ""}<br />{addr.street}, {addr.postalCode} {addr.city}{addr.phone ? <><br /><a href={`tel:${addr.phone}`}>{addr.phone}</a></> : null}</> : "Pick-up in Almere"}</td></tr>
                <tr><th scope="row">Deposit</th><td>{b.depositCents !== null ? eur(b.depositCents) : "—"}</td></tr>
                <tr><th scope="row">Customer notes</th><td style={{ whiteSpace: "pre-wrap" }}>{b.customerNotes || "—"}</td></tr>
                <tr><th scope="row">Internal notes</th><td style={{ whiteSpace: "pre-wrap" }}>{b.internalNotes || "—"}</td></tr>
              </tbody></table>
            )}
          </section>

          <section className="card">
            <h2>History</h2>
            <ol style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {b.history.map((h) => (
                <li key={h.id} style={{ borderLeft: `3px solid ${h.isInternal ? "var(--color-border-strong)" : "var(--color-primary)"}`, padding: "4px 0 12px 14px", marginBottom: 8 }}>
                  <div><strong>{h.fromStatus === h.toStatus ? "Note" : RENTAL_STATUS_LABEL[h.toStatus] ?? h.toStatus}</strong>{!h.isInternal ? <span className="badge badge-info" style={{ marginLeft: 8 }}>customer sees this</span> : null}</div>
                  <div className="small muted">{h.actor} · {fmtDate(h.createdAt)}</div>
                  {h.note ? <div style={{ whiteSpace: "pre-wrap" }}>{h.note}</div> : null}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside>
          {b.next.length && can("rentals.transition") ? (
            <section className="card">
              <h2>Next step</h2>
              <div style={{ display: "grid", gap: 8 }}>
                {b.next.map((s) => (
                  <button key={s} className={`btn ${["CONFIRMED", "OUT", "CLOSED"].includes(s) ? "btn-success" : ["CANCELLED", "DAMAGE_REPORTED"].includes(s) ? "btn-danger" : "btn-secondary"}`}
                    disabled={s === "CONFIRMED" && !allocated}
                    onClick={() => { setNote(""); setNotify(["CONFIRMED", "OUT", "EXTENDED", "CANCELLED"].includes(s)); setNewEnd(""); setInspection(Object.fromEntries(returnedUnits.map((i) => [i.unitId!, { ok: true, notes: "" }]))); setAction(s); }}>
                    {RENTAL_ACTION[s] ?? s}
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          <section className="card">
            <h2>Customer</h2>
            <p className="small"><a href={`/admin/customers/${b.customer.id}`}><strong>{b.customer.name}</strong></a><br /><a href={`mailto:${b.customer.email}?subject=${encodeURIComponent(b.reference)}`}>{b.customer.email}</a>{b.customer.phone ? <><br /><a href={`tel:${b.customer.phone}`}>{b.customer.phone}</a></> : null}<br /><span className="muted">{b.locale.toUpperCase()} · {b.customer.userId ? "portal account" : "no portal account"}</span></p>
          </section>
          <section className="card">
            <div className="card-head"><h2>Quotations</h2>{can("quotations.create") && pre ? <button className="btn btn-secondary btn-sm" onClick={() => setQuoting(true)}>Create</button> : null}</div>
            {b.quotations.length ? <ul style={{ paddingLeft: 18, margin: 0 }}>{b.quotations.map((q) => <li key={q.id} className="small"><a href={`/admin/quotations/${q.id}`} className="mono">{q.reference}</a> · {QUOTE_STATUS_LABEL[q.status]} · {eur(q.totalCents)}</li>)}</ul> : <p className="small muted">None yet. Sending a quotation marks the booking as quoted.</p>}
          </section>
        </aside>
      </div>

      {quoting ? <NewQuotationDialog open onClose={() => setQuoting(false)} preset={{ customerId: b.customer.id, customerName: b.customer.name, sourceType: "RENTAL", sourceId: b.id }} /> : null}
      <Dialog open={Boolean(action)} onClose={() => setAction(null)} title={action ? RENTAL_ACTION[action] ?? action : ""}
        footer={<><button className="btn btn-secondary" onClick={() => setAction(null)}>Cancel</button><button className="btn btn-primary" disabled={(action === "EXTENDED" && !newEnd) || (["CANCELLED", "DAMAGE_REPORTED"].includes(action ?? "") && !note.trim())} onClick={async () => {
          const body: Record<string, unknown> = { to: action, note, notifyCustomer: notify };
          if (action === "EXTENDED") body.endsAt = newEnd;
          if (action === "INSPECTED") body.inspection = Object.entries(inspection).map(([unitId, x]) => ({ unitId, ...x }));
          if (await run(() => api(`/admin/rentals/${id}/transition`, { body }), "Updated")) setAction(null);
        }}>Confirm</button></>}>
        {action === "CONFIRMED" ? <p>The allocated units are reserved for {day(b.startsAt)} – {day(b.lastDay)}.</p> : null}
        {action === "OUT" ? <p>The units are marked as rented. Check that the customer has received the instructions and the rental agreement.</p> : null}
        {action === "RETURNED" ? <p>The units are taken out of circulation until they are inspected.</p> : null}
        {action === "EXTENDED" ? <div className="field"><label htmlFor="ne">New last day</label><input id="ne" type="date" min={b.lastDay.slice(0, 10)} value={newEnd} onChange={(e) => setNewEnd(e.target.value)} /><span className="hint">Fails if a unit is already booked by someone else in the extra days.</span></div> : null}
        {action === "INSPECTED" ? returnedUnits.map((i) => (
          <div key={i.id} style={{ borderBottom: "1px solid var(--color-border)", paddingBottom: 8, marginBottom: 8 }}>
            <strong>{i.product}</strong> <span className="mono small">{i.unit?.serialNumber}</span>
            <Checkbox label="In good order (back in stock)" checked={inspection[i.unitId!]?.ok ?? true} onChange={(ok) => setInspection({ ...inspection, [i.unitId!]: { ...(inspection[i.unitId!] ?? { notes: "" }), ok } })} />
            <TextField label="Inspection notes" value={inspection[i.unitId!]?.notes ?? ""} onChange={(notes) => setInspection({ ...inspection, [i.unitId!]: { ...(inspection[i.unitId!] ?? { ok: true }), notes } })} placeholder="e.g. cleaned, filters replaced, hours" />
          </div>
        )) : null}
        <TextField label={["CANCELLED", "DAMAGE_REPORTED"].includes(action ?? "") ? "Reason (required)" : "Note"} value={note} onChange={setNote} multiline rows={2} />
        <Checkbox label="Inform the customer (e-mail and portal)" checked={notify} onChange={setNotify} hint="The note is included." />
      </Dialog>
    </>
  );
}

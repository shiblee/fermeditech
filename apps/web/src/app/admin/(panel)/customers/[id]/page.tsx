"use client";
// Customer portal (admin) → one customer: its repair jobs, branches, sign-in accounts and details.
import { use, useCallback, useEffect, useState } from "react";
import { passwordProblems } from "@fermeditech/shared";
import { api, errorText } from "@/lib/admin-api";
import { PASSWORD_HINT } from "@/lib/password-hint";
import { Alert, Checkbox, Dialog, Empty, fmtDate, SelectField, SkeletonRows, Tabs, TextField, useConfirm, useToast } from "@/components/admin/ui";
import { fieldErrorsOf, FilePicker, fmtDay, generatePassword, INVOICE_STATUSES, INVOICE_TONE, JOB_STATUSES, label, STATUS_TONE, type FileRef } from "@/components/admin/CustomerPortalAdmin";

interface Loc { id: string; name: string; address: string; postcode: string; city: string; contactName: string; phone: string; email: string; facilityManager: string; isActive: boolean; jobs?: number }
interface Account { id: string; name: string; email: string; locale: string; canSignIn: boolean; location: { id: string; name: string } | null; lastLoginAt: string | null }
interface Job { id: string; orderNumber: string; status: string; invoiceStatus: string; location: { id: string; name: string } | null; pickupDate: string | null; deliveryDate: string | null; contactName: string; itemCount: number; hasWorkOrder: boolean; hasInvoice: boolean }
interface Org { id: string; name: string; email: string; phone: string; notes: string; isActive: boolean; logo: FileRef | null; loanTerms: FileRef | null }
interface Data { organization: Org; locations: Loc[]; users: Account[]; jobs: Job[] }

const EMPTY_LOC: Loc = { id: "", name: "", address: "", postcode: "", city: "", contactName: "", phone: "", email: "", facilityManager: "", isActive: true };
type AccountEdit = { id?: string; name: string; email: string; locale: string; locationId: string; password: string; canSignIn: boolean; sendInvite: boolean };

export default function CustomerAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState(() => (typeof location !== "undefined" && location.hash ? location.hash.slice(1) : "jobs"));
  const [loc, setLoc] = useState<Loc | null>(null);
  const [acc, setAcc] = useState<AccountEdit | null>(null);
  const [org, setOrg] = useState<Org | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [jobQ, setJobQ] = useState("");

  const load = useCallback(() => api<Data>(`/admin/customers/${id}`).then((d) => { setData(d); setOrg(d.organization); }).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { load(); }, [load]);
  const switchTab = (t: string) => { setTab(t); history.replaceState(null, "", `#${t}`); };

  const run = async (fn: () => Promise<unknown>, done: string, after?: () => void) => {
    setBusy(true); setErrs({});
    try { await fn(); toast(done); after?.(); await load(); } catch (e) { const f = fieldErrorsOf(e); if (f) setErrs(f); else toast(errorText(e), true); } finally { setBusy(false); }
  };

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data || !org) return <SkeletonRows rows={8} />;
  const o = data.organization;

  const saveLoc = () => loc && run(() => {
    const { id: locId, jobs: _j, ...body } = loc;
    return locId ? api(`/admin/customer-locations/${locId}`, { method: "PUT", body }) : api(`/admin/customers/${id}/locations`, { body });
  }, "Branch saved", () => setLoc(null));
  const deleteLoc = async (l: Loc) => {
    if (await confirm({ title: `Delete ${l.name}?`, message: "The branch is removed. A branch with repair jobs cannot be deleted; mark it inactive instead.", confirmLabel: "Delete", tone: "danger" }))
      run(() => api(`/admin/customer-locations/${l.id}`, { method: "DELETE" }), "Branch deleted");
  };
  const pwError = acc?.password && passwordProblems(acc.password).length ? PASSWORD_HINT : "";
  const saveAcc = () => acc && run(() => {
    const { id: userId, locationId, ...rest } = acc;
    const body = { ...rest, locationId: locationId || null };
    return userId ? api(`/admin/customer-users/${userId}`, { method: "PUT", body }) : api(`/admin/customers/${id}/users`, { body });
  }, acc.sendInvite ? "Account saved and invitation sent" : "Account saved", () => setAcc(null));
  const deleteAcc = async (a: Account) => {
    if (await confirm({ title: `Delete the account of ${a.name}?`, message: `${a.email} can no longer sign in to the customer portal.`, confirmLabel: "Delete", tone: "danger" }))
      run(() => api(`/admin/customer-users/${a.id}`, { method: "DELETE" }), "Account deleted");
  };
  const saveOrg = () => run(() => api(`/admin/customers/${id}`, { method: "PUT", body: {
    name: org.name, email: org.email, phone: org.phone, notes: org.notes, isActive: org.isActive, logoFileId: org.logo?.id ?? null, loanTermsFileId: org.loanTerms?.id ?? null,
  } }), "Customer saved");
  const deleteOrg = async () => {
    if (await confirm({ title: `Delete ${o.name}?`, message: <>This deletes the customer with <strong>all</strong> its branches, accounts, repair jobs and files. This cannot be undone.</>, confirmLabel: "Delete everything", tone: "danger" })) {
      setBusy(true);
      try { await api(`/admin/customers/${id}`, { method: "DELETE" }); location.href = "/admin/customers"; } catch (e) { toast(errorText(e), true); setBusy(false); }
    }
  };
  const needle = jobQ.trim().toLowerCase();
  const jobs = data.jobs.filter((j) => !needle || [j.location?.name, j.orderNumber, j.contactName].some((s) => s?.toLowerCase().includes(needle)));

  return (
    <>
      <p style={{ margin: "0 0 8px" }}><a href="/admin/customers">← Customer portal</a></p>
      <div className="page-header">
        <div>
          <h1>{o.name} {o.isActive ? null : <span className="badge badge-neutral">Blocked</span>}</h1>
          <p className="muted" style={{ margin: 0 }}>{data.locations.length} branches · {data.users.length} accounts · {data.jobs.length} repair jobs</p>
        </div>
        <button className="btn btn-primary" disabled={!data.locations.length} title={data.locations.length ? undefined : "Add a branch first"}
          onClick={() => { location.href = `/admin/customers/${id}/jobs/new`; }}>New repair job</button>
      </div>

      <Tabs label="Customer" active={tab} onChange={switchTab} tabs={[
        { id: "jobs", label: `Repair jobs (${data.jobs.length})` }, { id: "branches", label: `Branches (${data.locations.length})` },
        { id: "accounts", label: `Accounts (${data.users.length})` }, { id: "details", label: "Details" },
      ]} />

      {tab === "jobs" ? (
        !data.jobs.length ? <Empty icon="wrench" title="No repair jobs yet">{data.locations.length ? "Add the first repair job with “New repair job”." : "Add the customer's branches first (tab Branches)."}</Empty> : (
          <>
            <input type="search" aria-label="Search repair jobs" placeholder="Search branch, order number, contact…" value={jobQ} onChange={(e) => setJobQ(e.target.value)} style={{ width: "100%", maxWidth: 360, minHeight: 40, marginBottom: 12 }} />
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Branch</th><th>Order number</th><th>Pickup</th><th>Delivery</th><th>Devices</th><th>Contact</th><th>Status</th><th>Invoice</th><th>Documents</th><th /></tr></thead>
                <tbody>
                  {jobs.map((j) => (
                    <tr key={j.id}>
                      <td><a href={`/admin/customers/${id}/jobs/${j.id}`}><strong>{j.location?.name ?? "—"}</strong></a></td>
                      <td>{j.orderNumber || "—"}</td>
                      <td>{fmtDay(j.pickupDate)}</td>
                      <td>{fmtDay(j.deliveryDate)}</td>
                      <td>{j.itemCount}</td>
                      <td>{j.contactName || "—"}</td>
                      <td><span className={`badge ${STATUS_TONE[j.status]}`}>{label(JOB_STATUSES, j.status)}</span></td>
                      <td><span className={`badge ${INVOICE_TONE[j.invoiceStatus]}`}>{label(INVOICE_STATUSES, j.invoiceStatus)}</span></td>
                      <td className="small">{[j.hasWorkOrder && "Work order", j.hasInvoice && "Invoice"].filter(Boolean).join(", ") || <span className="muted">—</span>}</td>
                      <td><a className="btn btn-secondary btn-sm" href={`/admin/customers/${id}/jobs/${j.id}`}>Edit</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : null}

      {tab === "branches" ? (
        <>
          <div className="btn-row" style={{ marginBottom: 12 }}><button className="btn btn-secondary" onClick={() => { setErrs({}); setLoc({ ...EMPTY_LOC }); }}>Add branch</button></div>
          {!data.locations.length ? <Empty icon="mapPin" title="No branches yet">Add each location (vestiging) where Fermeditech picks up equipment.</Empty> : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Branch</th><th>Address</th><th>Contact</th><th>Facility manager</th><th>Repair jobs</th><th /></tr></thead>
                <tbody>
                  {data.locations.map((l) => (
                    <tr key={l.id}>
                      <td><strong>{l.name}</strong>{l.isActive ? null : <> <span className="badge badge-neutral">Inactive</span></>}</td>
                      <td className="small">{l.address}<div className="muted">{[l.postcode, l.city].filter(Boolean).join(" ")}</div></td>
                      <td className="small">{l.contactName || "—"}<div className="muted">{[l.phone, l.email].filter(Boolean).join(" · ")}</div></td>
                      <td className="small">{l.facilityManager || "—"}</td>
                      <td>{l.jobs ?? 0}</td>
                      <td className="btn-row">
                        <button className="btn btn-secondary btn-sm" onClick={() => { setErrs({}); setLoc(l); }}>Edit</button>
                        <button className="btn btn-ghost btn-sm" disabled={Boolean(l.jobs)} title={l.jobs ? "This branch has repair jobs" : undefined} onClick={() => deleteLoc(l)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      {tab === "accounts" ? (
        <>
          <div className="btn-row" style={{ marginBottom: 12 }}>
            <button className="btn btn-secondary" onClick={() => { setErrs({}); setShowPw(false); setAcc({ name: "", email: "", locale: "nl", locationId: "", password: "", canSignIn: true, sendInvite: true }); }}>Add account</button>
          </div>
          {!data.users.length ? <Empty icon="user" title="No accounts yet">Add the people who may sign in to the customer portal for {o.name}.</Empty> : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Name</th><th>E-mail</th><th>Sees</th><th>Language</th><th>Sign-in</th><th /></tr></thead>
                <tbody>
                  {data.users.map((a) => (
                    <tr key={a.id}>
                      <td><strong>{a.name}</strong></td>
                      <td>{a.email}</td>
                      <td>{a.location ? `Only ${a.location.name}` : "All branches"}</td>
                      <td>{a.locale.toUpperCase()}</td>
                      <td className="small">{!a.canSignIn ? <span className="badge badge-warning">Blocked</span> : a.lastLoginAt ? `Last sign-in ${fmtDate(a.lastLoginAt)}` : <span className="muted">Never signed in</span>}</td>
                      <td className="btn-row">
                        <button className="btn btn-secondary btn-sm" onClick={() => { setErrs({}); setShowPw(false); setAcc({ id: a.id, name: a.name, email: a.email, locale: a.locale, locationId: a.location?.id ?? "", password: "", canSignIn: a.canSignIn, sendInvite: false }); }}>Edit</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => deleteAcc(a)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      {tab === "details" ? (
        <div className="split">
          <section className="card">
            <h2 style={{ marginTop: 0 }}>Details</h2>
            <TextField label="Organisation name" value={org.name} onChange={(name) => setOrg({ ...org, name })} required max={200} error={errs.name} />
            <div className="grid grid-2">
              <TextField label="General e-mail" type="email" value={org.email} onChange={(email) => setOrg({ ...org, email })} error={errs.email} />
              <TextField label="General phone" value={org.phone} onChange={(phone) => setOrg({ ...org, phone })} error={errs.phone} />
            </div>
            <TextField label="Internal notes (not shown to the customer)" multiline rows={3} value={org.notes} onChange={(notes) => setOrg({ ...org, notes })} />
            <FilePicker customerId={id} label="Logo (shown in the portal)" image accept="image/jpeg,image/png,image/webp" value={org.logo} onChange={(logo) => setOrg({ ...org, logo })} />
            <FilePicker customerId={id} label="Loan terms (Bruikleenvoorwaarden, PDF)" accept="application/pdf" value={org.loanTerms} onChange={(loanTerms) => setOrg({ ...org, loanTerms })} />
            <Checkbox label="Active: the customer's accounts may sign in" checked={org.isActive} onChange={(isActive) => setOrg({ ...org, isActive })} />
            <button className="btn btn-primary" disabled={busy || !org.name.trim()} onClick={saveOrg}>{busy ? "Saving…" : "Save"}</button>
          </section>
          <aside className="card">
            <h2 style={{ marginTop: 0 }}>Delete customer</h2>
            <p className="small">Deletes the customer with all branches, accounts, repair jobs and files.</p>
            <button className="btn btn-danger" disabled={busy} onClick={deleteOrg}>Delete {o.name}</button>
          </aside>
        </div>
      ) : null}

      <Dialog open={Boolean(loc)} onClose={() => setLoc(null)} title={loc?.id ? `Edit ${loc.name}` : "Add branch"} wide footer={<>
        <button className="btn btn-secondary" onClick={() => setLoc(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || !loc?.name.trim()} onClick={saveLoc}>Save</button>
      </>}>
        {loc ? (
          <>
            <TextField label="Branch name (vestiging)" value={loc.name} onChange={(name) => setLoc({ ...loc, name })} required max={200} error={errs.name} />
            <TextField label="Address" value={loc.address} onChange={(address) => setLoc({ ...loc, address })} error={errs.address} />
            <div className="grid grid-2">
              <TextField label="Postcode" value={loc.postcode} onChange={(postcode) => setLoc({ ...loc, postcode })} error={errs.postcode} />
              <TextField label="City" value={loc.city} onChange={(city) => setLoc({ ...loc, city })} error={errs.city} />
              <TextField label="Contact person" value={loc.contactName} onChange={(contactName) => setLoc({ ...loc, contactName })} error={errs.contactName} />
              <TextField label="Phone" value={loc.phone} onChange={(phone) => setLoc({ ...loc, phone })} error={errs.phone} />
              <TextField label="E-mail" type="email" value={loc.email} onChange={(email) => setLoc({ ...loc, email })} error={errs.email} />
              <TextField label="Facility manager" value={loc.facilityManager} onChange={(facilityManager) => setLoc({ ...loc, facilityManager })} error={errs.facilityManager} />
            </div>
            <Checkbox label="Active branch" checked={loc.isActive} onChange={(isActive) => setLoc({ ...loc, isActive })} />
          </>
        ) : null}
      </Dialog>

      <Dialog open={Boolean(acc)} onClose={() => setAcc(null)} title={acc?.id ? `Edit ${acc.name}` : "Add account"} wide footer={<>
        <button className="btn btn-secondary" onClick={() => setAcc(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || !acc?.name.trim() || !acc?.email.trim() || Boolean(pwError)} onClick={saveAcc}>Save</button>
      </>}>
        {acc ? (
          <>
            <div className="grid grid-2">
              <TextField label="Name" value={acc.name} onChange={(name) => setAcc({ ...acc, name })} required error={errs.name} />
              <TextField label="E-mail address (sign-in)" type="email" value={acc.email} onChange={(email) => setAcc({ ...acc, email })} required error={errs.email} />
              <SelectField label="Sees" keepOrder value={acc.locationId} onChange={(locationId) => setAcc({ ...acc, locationId })}
                options={[{ value: "", label: "All branches" }, ...data.locations.map((l) => ({ value: l.id, label: `Only ${l.name}` }))]} />
              <SelectField label="Language of e-mails" keepOrder value={acc.locale} onChange={(locale) => setAcc({ ...acc, locale })} options={[{ value: "nl", label: "Dutch" }, { value: "en", label: "English" }]} />
            </div>
            {errs.locationId ? <p className="small" style={{ color: "var(--color-danger)" }}>{errs.locationId}</p> : null}
            <div className="field" style={{ marginBottom: 4 }}>
              <label htmlFor="cust-pw">{acc.id ? "New password (optional)" : "Password (optional)"}</label>
              <div className="password-wrap">
                <input id="cust-pw" type={showPw ? "text" : "password"} autoComplete="new-password" value={acc.password} aria-invalid={Boolean(pwError || errs.password)}
                  onChange={(e) => setAcc({ ...acc, password: e.target.value })} />
                <button type="button" className="password-toggle" onClick={() => setShowPw((v) => !v)} aria-pressed={showPw} aria-controls="cust-pw">{showPw ? "Hide" : "Show"}</button>
              </div>
              {pwError || errs.password ? <span className="error">{errs.password || pwError}</span> : <span className="hint">Leave empty to let the customer set their own password with the e-mailed code (send the invitation).</span>}
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAcc({ ...acc, password: generatePassword() }); setShowPw(true); }}>Generate a strong password</button>
            <Checkbox label="Allowed to sign in" checked={acc.canSignIn} onChange={(canSignIn) => setAcc({ ...acc, canSignIn })} />
            <Checkbox label="E-mail an invitation with the sign-in address and how to set the password" checked={acc.sendInvite} onChange={(sendInvite) => setAcc({ ...acc, sendInvite })} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}

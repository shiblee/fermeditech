"use client";
// Customers → one organisation (imported from the old portal): its details. Its repair jobs are under Jobs.
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Checkbox, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { fieldErrorsOf, FilePicker, type FileRef } from "@/components/admin/CustomerPortalAdmin";

interface Org { id: string; name: string; email: string; phone: string; notes: string; isActive: boolean; logo: FileRef | null; loanTerms: FileRef | null }
interface Data { organization: Org; locations: { id: string }[]; jobs: { id: string }[] }

export default function CustomerAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [org, setOrg] = useState<Org | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api<Data>(`/admin/customers/${id}`).then((d) => { setData(d); setOrg(d.organization); }).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, done: string, after?: () => void) => {
    setBusy(true); setErrs({});
    try { await fn(); toast(done); after?.(); await load(); } catch (e) { const f = fieldErrorsOf(e); if (f) setErrs(f); else toast(errorText(e), true); } finally { setBusy(false); }
  };

  if (error) return <><p><a href="/admin/customers">← Customers</a></p><Alert tone="danger">{error}</Alert></>;
  if (!data || !org) return <SkeletonRows rows={8} />;
  const o = data.organization;

  const saveOrg = () => run(() => api(`/admin/customers/${id}`, { method: "PUT", body: {
    name: org.name, email: org.email, phone: org.phone, notes: org.notes, isActive: org.isActive, logoFileId: org.logo?.id ?? null, loanTermsFileId: org.loanTerms?.id ?? null,
  } }), "Customer saved");

  return (
    <>
      <p style={{ margin: "0 0 8px" }}><a href="/admin/customers">← Customers</a></p>
      <div className="page-header">
        <div>
          <h1>{o.name} {o.isActive ? null : <span className="badge badge-neutral">Blocked</span>}</h1>
          <p className="muted" style={{ margin: 0 }}>Organisation</p>
        </div>
        <div className="btn-row">
          <a className="btn btn-secondary" href={`/admin/jobs?customer=organization:${id}`}>View repair jobs ({data.jobs.length})</a>
          <button className="btn btn-primary" disabled={!data.locations.length} title={data.locations.length ? undefined : "This organisation has no branches"}
            onClick={() => { location.href = `/admin/jobs/new?customer=organization:${id}`; }}>New repair job</button>
        </div>
      </div>

      <div>
        <section className="card" style={{ maxWidth: 820 }}>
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
      </div>
    </>
  );
}

"use client";
// Jobs → new repair job: first choose the company, then one of its customers, then fill in the job.
// "No company" lists the customers without one. ?customer=person:<id> or organization:<id> chooses the customer
// (and its company) up front, from a customer's page.
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Select, SkeletonRows } from "@/components/admin/ui";
import { useCompanies } from "@/components/admin/CustomerPortalAdmin";
import { CustomerJobEditor } from "@/components/admin/CustomerJobEditor";
import { CustomerPicker, type CustomerChoice as Choice } from "@/components/admin/CustomerPicker";


/** The "company" of the customers that have none. */
const NONE = "none";

export default function NewJobPage() {
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [error, setError] = useState("");
  const [value, setValue] = useState("");
  const [chosen, setChosen] = useState("");
  const [company, setCompany] = useState("");
  const companies = useCompanies();
  useEffect(() => {
    const pre = new URLSearchParams(location.search).get("customer") ?? "";
    api<{ items: Choice[] }>("/admin/repair-job-customers").then((r) => {
      setChoices(r.items);
      const c = r.items.find((x) => `${x.kind}:${x.id}` === pre);
      if (c) { setCompany(c.companyId || NONE); setValue(pre); setChosen(pre); }
    }).catch((e) => setError(errorText(e)));
  }, []);

  if (error) return <><p><a href="/admin/jobs">← Jobs</a></p><Alert tone="danger">{error}</Alert></>;
  if (!choices || !companies) return <SkeletonRows rows={6} />;
  const inCompany = choices.filter((c) => (company === NONE ? !c.companyId : c.companyId === company));
  const withoutCompany = choices.filter((c) => !c.companyId).length;
  const count = (id: string) => choices.filter((c) => c.companyId === id).length;
  if (chosen) {
    const [kind, id] = chosen.split(":");
    return <CustomerJobEditor key={chosen} accountId={kind === "person" ? id : undefined} customerId={kind === "organization" ? id : ""} onChangeCustomer={() => setChosen("")} />;
  }

  return (
    <>
      <p style={{ margin: "0 0 8px" }}><a href="/admin/jobs">← Jobs</a></p>
      <div className="page-header"><div><h1>New repair job</h1><p className="muted" style={{ margin: 0 }}>Step 1 of 2: choose the company, then the customer.</p></div></div>
      <section className="card" style={{ maxWidth: 640 }}>
        {!choices.length ? (
          <Alert tone="info">There are no customers yet. Approve a request under <a href="/admin/customers">Customers</a> first.</Alert>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); if (value) setChosen(value); }}>
            <div className="field">
              <label htmlFor="job-company">Company<span className="req-star" aria-hidden="true"> *</span></label>
              <Select keepOrder id="job-company" value={company} autoFocus onChange={(e) => { setCompany(e.target.value); setValue(""); }}>
                <option value="" disabled>Choose a company…</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name} ({count(c.id)})</option>)}
                {withoutCompany ? <option value={NONE}>No company ({withoutCompany})</option> : null}
              </Select>
            </div>
            <div className="field">
              <span className="label">Customer<span className="req-star" aria-hidden="true"> *</span></span>
              <CustomerPicker key={company} choices={inCompany} value={value} onChange={setValue} disabled={!company}
                placeholder={!company ? "Choose a company first" : inCompany.length ? "Search by name or e-mail…" : "This company has no customers yet"} />
              <span className="hint">The job, its documents and its status are shown to this customer in the customer portal.</span>
            </div>
            <div className="btn-row" style={{ marginTop: 16 }}>
              <a className="btn btn-secondary" href="/admin/jobs">Cancel</a>
              <button className="btn btn-primary" type="submit" disabled={!value}>Continue</button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}

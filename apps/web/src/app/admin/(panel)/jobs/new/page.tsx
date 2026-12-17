"use client";
// Jobs → new repair job: first choose the customer (a person or an organisation), then fill in the job.
// ?customer=person:<id> or organization:<id> chooses the customer up front (from a customer's page).
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { CustomerJobEditor } from "@/components/admin/CustomerJobEditor";
import { CustomerPicker, type CustomerChoice as Choice } from "@/components/admin/CustomerPicker";


export default function NewJobPage() {
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [error, setError] = useState("");
  const [value, setValue] = useState("");
  const [chosen, setChosen] = useState("");
  useEffect(() => {
    const pre = new URLSearchParams(location.search).get("customer") ?? "";
    api<{ items: Choice[] }>("/admin/repair-job-customers").then((r) => {
      setChoices(r.items);
      if (r.items.some((c) => `${c.kind}:${c.id}` === pre)) { setValue(pre); setChosen(pre); }
    }).catch((e) => setError(errorText(e)));
  }, []);

  if (error) return <><p><a href="/admin/jobs">← Jobs</a></p><Alert tone="danger">{error}</Alert></>;
  if (!choices) return <SkeletonRows rows={6} />;
  if (chosen) {
    const [kind, id] = chosen.split(":");
    return <CustomerJobEditor key={chosen} accountId={kind === "person" ? id : undefined} customerId={kind === "organization" ? id : ""} onChangeCustomer={() => setChosen("")} />;
  }

  return (
    <>
      <p style={{ margin: "0 0 8px" }}><a href="/admin/jobs">← Jobs</a></p>
      <div className="page-header"><div><h1>New repair job</h1><p className="muted" style={{ margin: 0 }}>Step 1 of 2: choose the customer.</p></div></div>
      <section className="card" style={{ maxWidth: 640 }}>
        {!choices.length ? (
          <Alert tone="info">There are no customers yet. Approve a request under <a href="/admin/customers">Customers</a> first.</Alert>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); if (value) setChosen(value); }}>
            <div className="field">
              <span className="label">Customer<span className="req-star" aria-hidden="true"> *</span></span>
              <CustomerPicker choices={choices} value={value} onChange={setValue} autoFocus />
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

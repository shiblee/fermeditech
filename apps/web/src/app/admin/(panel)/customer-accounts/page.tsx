"use client";
// Personal accounts: people whose request for customer-portal access was approved. They belong to no customer and
// no branch; the admin adds repair jobs to each person directly.
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, fmtDate, SkeletonRows } from "@/components/admin/ui";

interface Row { id: string; name: string; email: string; phone: string; canSignIn: boolean; jobs: number; createdAt: string }

export default function PersonalAccountsPage() {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const h = setTimeout(() => {
      api<{ items: Row[] }>(`/admin/customer-accounts${q ? `?q=${encodeURIComponent(q)}` : ""}`)
        .then((r) => { setItems(r.items); setError(""); }).catch((e) => setError(errorText(e)));
    }, 200);
    return () => clearTimeout(h);
  }, [q]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Personal accounts</h1>
          <p className="muted" style={{ margin: 0 }}>People whose <a href="/admin/customer-requests">customer request</a> was approved. Open a person to add their repair jobs.</p>
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="inquiry-toolbar toolbar-search-first">
        <input type="search" aria-label="Search accounts" placeholder="Name, e-mail or phone…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!items ? <SkeletonRows /> : !items.length ? (
        <div className="card"><Empty icon="user" title="Nothing here">{q ? "No accounts match this search." : "No personal accounts yet. They are made by approving a customer request."}</Empty></div>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Name</th><th>E-mail</th><th>Phone</th><th>Repair jobs</th><th>Sign-in</th><th>Since</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td><a href={`/admin/customer-accounts/${a.id}`}><strong>{a.name}</strong></a></td>
                  <td className="small" style={{ whiteSpace: "nowrap" }}>{a.email}</td>
                  <td className="small" style={{ whiteSpace: "nowrap" }}>{a.phone || <span className="muted">—</span>}</td>
                  <td>{a.jobs}</td>
                  <td>{a.canSignIn ? <span className="badge badge-success">Allowed</span> : <span className="badge badge-neutral">Blocked</span>}</td>
                  <td className="small muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(a.createdAt)}</td>
                  <td><a className="btn btn-secondary btn-sm" href={`/admin/customer-accounts/${a.id}`}>Open</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

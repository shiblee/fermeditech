"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, fmtDate, SkeletonRows } from "@/components/admin/ui";

interface T { key: string; group: string; subject: string; variables: string[]; customised: Record<string, string | null> }

export default function EmailTemplates() {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api("/admin/email-templates").then((r) => setItems(r.items)).catch((e) => setError(errorText(e))); }, []);
  const groups = [...new Set(items?.map((i) => i.group) ?? [])];
  return (
    <>
      <div className="page-header"><div><h1>E-mail templates</h1><p>The messages customers receive. Change the wording per language; the layout, buttons and footer are added automatically.</p></div><a className="btn btn-secondary" href="/admin/email-logs">E-mail log</a></div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!items ? <SkeletonRows /> : groups.map((g) => (
        <section key={g} className="card">
          <h2>{g}</h2>
          <table className="data"><thead><tr><th>Template</th><th>Subject (Dutch)</th><th>NL</th><th>EN</th></tr></thead>
            <tbody>{items.filter((i) => i.group === g).map((i) => (
              <tr key={i.key}>
                <td><a href={`/admin/email-templates/${i.key}`} className="mono" style={{ fontWeight: 600 }}>{i.key}</a></td>
                <td className="small">{i.subject}</td>
                {["nl", "en"].map((l) => <td key={l}>{i.customised[l] ? <span className="badge badge-info" title={fmtDate(i.customised[l])}>customised</span> : <span className="badge badge-neutral">default</span>}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </section>
      ))}
    </>
  );
}

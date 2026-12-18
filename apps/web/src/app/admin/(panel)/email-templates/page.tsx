"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, fmtDate, SkeletonRows } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";

interface T { key: string; group: string; subject: string; variables: string[]; customised: Record<string, string | null> }

export default function EmailTemplates() {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState("");
  const s = useSort();
  useEffect(() => { api("/admin/email-templates").then((r) => setItems(r.items)).catch((e) => setError(errorText(e))); }, []);
  const groups = [...new Set(items?.map((i) => i.group) ?? [])];
  return (
    <>
      <div className="page-header"><div><h1>E-mail templates</h1></div><a className="btn btn-secondary" href="/admin/email-logs">E-mail log</a></div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!items ? <SkeletonRows /> : groups.map((g) => (
        <section key={g} className="card">
          <h2>{g}</h2>
          <table className="data"><thead><tr><SortTh s={s} k="key">Template</SortTh><SortTh s={s} k="subject">Subject (Dutch)</SortTh><SortTh s={s} k="nl">NL</SortTh><SortTh s={s} k="en">EN</SortTh></tr></thead>
            <tbody>{sortRows(items.filter((i) => i.group === g), s.sort, { key: (i) => i.key, subject: (i) => i.subject, nl: (i) => (i.customised.nl ? "customised" : "default"), en: (i) => (i.customised.en ? "customised" : "default") }).map((i) => (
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

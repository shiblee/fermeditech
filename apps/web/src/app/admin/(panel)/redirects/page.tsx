"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Dialog, Empty, fmtDate, Pagination, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { Icon } from "@/components/Icon";

interface R { id: string; fromPath: string; toPath: string; statusCode: number; hits: number; source: string; note: string | null; lastHitAt: string | null; updatedAt: string }
const SOURCE: Record<string, string> = { MANUAL: "Manual", AUTO: "Address change", IMPORT: "Imported" };

export default function Redirects() {
  const can = useCan();
  const toast = useToast();
  const [f, setF] = useState({ q: "", source: "", unused: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: R[]; total: number; pageCount: number } | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<{ id?: string; fromPath: string; toPath: string; statusCode: string; note: string } | null>(null);
  const [importText, setImportText] = useState<string | null>(null);
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/redirects?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  return (
    <>
      <div className="page-header">
        <div><h1>Redirects</h1><p>Old addresses that forward visitors and search engines. Address changes of live pages, articles and products are added automatically.</p></div>
        <div className="btn-row">
          {can("redirects.import") ? <button className="btn btn-secondary" onClick={() => setImportText("")}>Import</button> : null}
          {can("redirects.create") ? <button className="btn btn-primary" onClick={() => setEdit({ fromPath: "", toPath: "", statusCode: "301", note: "" })}><Icon name="plus" />New redirect</button> : null}
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="toolbar">
        <input type="search" aria-label="Search" placeholder="Address…" value={f.q} onChange={(e) => { setF({ ...f, q: e.target.value }); setPage(1); }} />
        <select aria-label="Source" value={f.source} onChange={(e) => { setF({ ...f, source: e.target.value }); setPage(1); }}><option value="">All sources</option>{Object.entries(SOURCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label className="check"><input type="checkbox" checked={Boolean(f.unused)} onChange={(e) => setF({ ...f, unused: e.target.checked ? "1" : "" })} />Never used</label>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="arrowRight" title="No redirects" /></div> : (
        <>
          <div className="table-wrap"><table className="data">
            <thead><tr><th>From</th><th>To</th><th>Type</th><th>Source</th><th>Hits</th><th /></tr></thead>
            <tbody>{data.items.map((r) => (
              <tr key={r.id}>
                <td className="mono small">{r.fromPath}</td>
                <td className="mono small"><a href={r.toPath} target="_blank" rel="noopener">{r.toPath}</a></td>
                <td className="small">{r.statusCode === 301 || r.statusCode === 308 ? "Permanent" : "Temporary"} ({r.statusCode})</td>
                <td className="small">{SOURCE[r.source]}{r.note ? <div className="muted">{r.note}</div> : null}</td>
                <td className="small">{r.hits}{r.lastHitAt ? <div className="muted">last {fmtDate(r.lastHitAt)}</div> : null}</td>
                <td><div className="btn-row">
                  {can("redirects.edit") ? <button className="btn btn-ghost btn-sm" onClick={() => setEdit({ id: r.id, fromPath: r.fromPath, toPath: r.toPath, statusCode: String(r.statusCode), note: r.note ?? "" })}>Edit</button> : null}
                  {can("redirects.delete") ? <button className="btn btn-ghost btn-sm" onClick={async () => { if (confirm(`Delete the redirect from ${r.fromPath}?`)) { await api(`/admin/redirects/${r.id}`, { method: "DELETE" }); load(); } }}>Delete</button> : null}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? "Edit redirect" : "New redirect"}
        footer={<><button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" disabled={!edit?.fromPath || !edit?.toPath} onClick={async () => {
          const body = { fromPath: edit!.fromPath, toPath: edit!.toPath, statusCode: Number(edit!.statusCode), note: edit!.note };
          try { if (edit!.id) await api(`/admin/redirects/${edit!.id}`, { method: "PUT", body }); else await api("/admin/redirects", { body }); toast("Saved"); setEdit(null); load(); } catch (e) { toast(errorText(e), true); }
        }}>Save</button></>}>
        {edit ? (
          <>
            <TextField label="Old address" value={edit.fromPath} onChange={(fromPath) => setEdit({ ...edit, fromPath })} placeholder="/oude-pagina" hint="A path on this website. Query strings are ignored." />
            <TextField label="New address" value={edit.toPath} onChange={(toPath) => setEdit({ ...edit, toPath })} placeholder="/nl/nieuwe-pagina or https://…" />
            <SelectField label="Type" value={edit.statusCode} onChange={(statusCode) => setEdit({ ...edit, statusCode })} options={[{ value: "301", label: "Permanent (301): search engines move the ranking" }, { value: "302", label: "Temporary (302)" }]} />
            <TextField label="Note" value={edit.note} onChange={(note) => setEdit({ ...edit, note })} />
          </>
        ) : null}
      </Dialog>
      <Dialog open={importText !== null} onClose={() => setImportText(null)} title="Import redirects" wide
        footer={<><button className="btn btn-secondary" onClick={() => setImportText(null)}>Cancel</button><button className="btn btn-primary" disabled={!importText?.trim()} onClick={async () => {
          try { const r = await api<{ imported: number; errors: { line: number; message: string }[] }>("/admin/redirects/import", { body: { text: importText } }); toast(`${r.imported} imported${r.errors.length ? `, ${r.errors.length} skipped (line ${r.errors.map((e) => e.line).slice(0, 5).join(", ")})` : ""}`, r.errors.length > 0); setImportText(null); load(); } catch (e) { toast(errorText(e), true); }
        }}>Import</button></>}>
        <p className="small muted">One redirect per line: <span className="mono">old-address,new-address[,301|302]</span>. Comma, semicolon or tab separated; a header line is skipped.</p>
        <textarea aria-label="Redirects to import" rows={12} className="mono" value={importText ?? ""} onChange={(e) => setImportText(e.target.value)} placeholder={"/oude-url,/nl/nieuwe-url\n/zuurstof.html,/nl/producten,301"} />
      </Dialog>
    </>
  );
}

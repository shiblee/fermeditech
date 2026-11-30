"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { MediaBrowser } from "@/components/admin/MediaPicker";
import { Alert, Checkbox, Dialog, Empty, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

interface P { id?: string; name: string; logoId: string; url: string; isVisible: boolean; logo?: { small: string } }

export default function PartnersPage() {
  const can = useCan();
  const toast = useToast();
  const [items, setItems] = useState<P[] | null>(null);
  const [sitewide, setSitewide] = useState<boolean | null>(null);
  const [edit, setEdit] = useState<(P & { preview?: string }) | null>(null);
  const [error, setError] = useState("");

  const load = () => api<{ items: P[] }>("/admin/partners").then((r) => setItems(r.items));
  useEffect(() => {
    load().catch((e) => setError(errorText(e)));
    api<{ values: Record<string, { sitewide?: boolean }> }>("/admin/settings").then((r) => setSitewide(r.values["display.partners"]?.sitewide ?? true)).catch(() => setSitewide(null));
  }, []);

  const save = async () => {
    if (!edit) return;
    setError("");
    const body = { name: edit.name, logoId: edit.logoId, url: edit.url, isVisible: edit.isVisible };
    try {
      if (edit.id) await api(`/admin/partners/${edit.id}`, { method: "PUT", body });
      else await api("/admin/partners", { body });
      toast("Partner saved");
      setEdit(null);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const move = async (i: number, d: number) => {
    const list = [...items!];
    list.splice(i + d, 0, list.splice(i, 1)[0]!);
    setItems(list);
    try { await api("/admin/partners/order", { method: "PUT", body: { ids: list.map((p) => p.id) } }); } catch (e) { toast(errorText(e), true); load(); }
  };
  const toggleVisible = async (p: P) => {
    try { await api(`/admin/partners/${p.id}`, { method: "PUT", body: { name: p.name, logoId: p.logoId, url: p.url, isVisible: !p.isVisible } }); load(); } catch (e) { toast(errorText(e), true); }
  };
  const remove = async (p: P) => {
    if (!confirm(`Remove ${p.name}? The logo file stays in the media library.`)) return;
    try { await api(`/admin/partners/${p.id}`, { method: "DELETE" }); load(); } catch (e) { toast(errorText(e), true); }
  };
  const saveSitewide = async (v: boolean) => {
    setSitewide(v);
    try { await api("/admin/settings/display.partners", { method: "PUT", body: { sitewide: v } }); toast(v ? "Logos shown above the footer on every page" : "Site-wide logo strip switched off"); } catch (e) { toast(errorText(e), true); setSitewide(!v); }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Partner logos</h1>
          <p>Brands and partners shown on the website. Logos appear in the order below, in grey, and colour up on hover.</p>
        </div>
        {can("partners.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setEdit({ name: "", logoId: "", url: "", isVisible: true }); }}>Add partner</button> : null}
      </div>
      {error && !edit ? <Alert tone="danger">{error}</Alert> : null}

      <section className="card">
        <h2>Where logos appear</h2>
        <ul className="muted" style={{ marginTop: 0 }}>
          <li>In every <strong>Partner logos</strong> section you add to a page (Pages &amp; homepage → add section). The homepage and contact page have one.</li>
          <li>As a strip above the footer on all other pages, when switched on below.</li>
        </ul>
        {sitewide !== null ? (
          <Checkbox label="Show the partner logos above the footer on every page" checked={sitewide} disabled={!can("settings.edit")} onChange={saveSitewide} hint="Pages that already contain a Partner logos section don't get the strip twice." />
        ) : null}
      </section>

      <section className="card">
        {!items ? <SkeletonRows /> : items.length === 0 ? <Empty icon="award" title="No partners yet">Add the first partner logo.</Empty> : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Order</th><th>Logo</th><th>Name</th><th>Link</th><th>Visible</th><th /></tr></thead>
              <tbody>
                {items.map((p, i) => (
                  <tr key={p.id}>
                    <td className="btn-row">
                      <button className="btn btn-ghost btn-sm" disabled={!can("partners.edit") || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${p.name} up`}>↑</button>
                      <button className="btn btn-ghost btn-sm" disabled={!can("partners.edit") || i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${p.name} down`}>↓</button>
                    </td>
                    <td><span style={{ display: "grid", placeItems: "center", width: 140, height: 56, background: "#fff", border: "1px solid var(--color-border)", borderRadius: 8 }}>{p.logo ? <img src={p.logo.small} alt="" style={{ maxWidth: 120, maxHeight: 44 }} /> : null}</span></td>
                    <td><strong>{p.name}</strong></td>
                    <td className="small">{p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer">{p.url}</a> : <span className="muted">—</span>}</td>
                    <td><input type="checkbox" aria-label={`${p.name} visible`} checked={p.isVisible} disabled={!can("partners.edit")} onChange={() => toggleVisible(p)} /></td>
                    <td className="btn-row">
                      {can("partners.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setEdit({ ...p, preview: p.logo?.small }); }}>Edit</button> : null}
                      {can("partners.delete") ? <button className="btn btn-danger btn-sm" onClick={() => remove(p)}>Remove</button> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? `Edit ${edit.name}` : "Add partner"} wide footer={<>
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!edit?.name || !edit?.logoId} onClick={save}>Save</button>
      </>}>
        {edit ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="grid grid-2">
              <TextField label="Name (used as alt text)" value={edit.name} onChange={(name) => setEdit({ ...edit, name })} max={120} required />
              <TextField label="Website (optional)" value={edit.url} onChange={(url) => setEdit({ ...edit, url })} hint="https://… The logo links here in a new tab." />
            </div>
            <Checkbox label="Visible on the website" checked={edit.isVisible} onChange={(isVisible) => setEdit({ ...edit, isVisible })} />
            <div className="field" style={{ marginTop: 16 }}>
              <span className="label">Logo</span>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <span style={{ display: "grid", placeItems: "center", width: 180, height: 72, background: "#fff", border: "1px solid var(--color-border)", borderRadius: 8 }}>
                  {edit.preview ? <img src={edit.preview} alt="" style={{ maxWidth: 160, maxHeight: 56 }} /> : <span className="muted small">No logo chosen</span>}
                </span>
                <span className="muted small">Use a logo on a white or transparent background (PNG/SVG-like), at least 200 px wide. Use only logos you may display.</span>
              </div>
            </div>
            <MediaBrowser type="image" selectedId={edit.logoId} onSelect={(m) => setEdit((e) => e && { ...e, logoId: m.id, preview: m.variants?.["480"] ?? m.url, name: e.name || m.originalName.replace(/\.[a-z]+$/i, "") })} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}

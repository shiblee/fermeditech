"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, SkeletonRows, useToast } from "@/components/admin/ui";

interface Lang { code: string; locale: string; name: string; isEnabled: boolean; isDefault: boolean; sortOrder: number }

export default function LanguagesPage() {
  const can = useCan();
  const toast = useToast();
  const [items, setItems] = useState<Lang[] | null>(null);
  const [error, setError] = useState("");
  const editable = can("languages.manage");

  useEffect(() => {
    api<{ items: Lang[] }>("/admin/languages").then((r) => setItems(r.items)).catch((e) => setError(errorText(e)));
  }, []);

  const save = async (l: Lang) => {
    setError("");
    try {
      const r = await api<{ items: Lang[] }>(`/admin/languages/${l.code}`, { method: "PUT", body: { name: l.name, locale: l.locale, isEnabled: l.isEnabled, isDefault: l.isDefault, sortOrder: l.sortOrder } });
      setItems(r.items);
      toast(`${l.name} saved`);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const patch = (code: string, p: Partial<Lang>) => setItems((list) => list!.map((l) => (l.code === code ? { ...l, ...p } : l)));

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Languages</h1>
          <p>The default language is used for visitors without a preference and as fallback for interface texts. Legal and medical pages never fall back.</p>
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!items ? <SkeletonRows /> : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><th scope="col">Code</th><th scope="col">Name</th><th scope="col">Locale</th><th scope="col">Order</th><th scope="col">Enabled</th><th scope="col">Default</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr>
            </thead>
            <tbody>
              {items.map((l) => (
                <tr key={l.code}>
                  <td className="mono">{l.code}</td>
                  <td><input type="text" aria-label={`Name of ${l.code}`} value={l.name} disabled={!editable} onChange={(e) => patch(l.code, { name: e.target.value })} /></td>
                  <td><input type="text" aria-label={`Locale of ${l.code}`} value={l.locale} disabled={!editable} onChange={(e) => patch(l.code, { locale: e.target.value })} /></td>
                  <td style={{ width: 100 }}><input type="number" aria-label={`Order of ${l.code}`} min={0} value={l.sortOrder} disabled={!editable} onChange={(e) => patch(l.code, { sortOrder: Number(e.target.value) })} /></td>
                  <td><input type="checkbox" aria-label={`${l.name} enabled`} checked={l.isEnabled} disabled={!editable} onChange={(e) => patch(l.code, { isEnabled: e.target.checked })} /></td>
                  <td><input type="radio" name="default" aria-label={`${l.name} is default`} checked={l.isDefault} disabled={!editable} onChange={() => patch(l.code, { isDefault: true })} /></td>
                  <td>{editable ? <button className="btn btn-secondary btn-sm" onClick={() => save(l)}>Save</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small" style={{ marginTop: 16 }}>Adding a further language requires its URL words and interface texts; the architecture supports it without redesign (see docs/05).</p>
    </>
  );
}

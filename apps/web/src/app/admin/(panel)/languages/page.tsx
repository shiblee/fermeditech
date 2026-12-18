"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, SkeletonRows, useToast } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";

interface Lang { code: string; locale: string; name: string; isEnabled: boolean; isDefault: boolean; sortOrder: number }

export default function LanguagesPage() {
  const can = useCan();
  const toast = useToast();
  const [items, setItems] = useState<Lang[] | null>(null);
  const [error, setError] = useState("");
  const s = useSort();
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
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!items ? <SkeletonRows /> : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><SortTh s={s} k="code" scope="col">Code</SortTh><SortTh s={s} k="name" scope="col">Name</SortTh><SortTh s={s} k="locale" scope="col">Locale</SortTh><SortTh s={s} k="order" scope="col">Order</SortTh><SortTh s={s} k="enabled" scope="col">Enabled</SortTh><SortTh s={s} k="default" scope="col">Default</SortTh><th scope="col"><span className="visually-hidden">Actions</span></th></tr>
            </thead>
            <tbody>
              {sortRows(items, s.sort, { code: (l) => l.code, name: (l) => l.name, locale: (l) => l.locale, order: (l) => l.sortOrder, enabled: (l) => l.isEnabled, default: (l) => l.isDefault }).map((l) => (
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

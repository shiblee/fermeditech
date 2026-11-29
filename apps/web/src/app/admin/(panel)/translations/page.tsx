"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Empty, SkeletonRows, useToast } from "@/components/admin/ui";

interface Data {
  locales: string[];
  namespaces: string[];
  completeness: Record<string, number>;
  items: { namespace: string; key: string; values: Record<string, string> }[];
}

export default function TranslationsPage() {
  const can = useCan();
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [ns, setNs] = useState("");
  const [q, setQ] = useState("");
  const [missing, setMissing] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const editable = can("translations.edit");

  const load = useCallback(() => {
    const qs = new URLSearchParams({ ...(ns ? { namespace: ns } : {}), ...(q ? { q } : {}), ...(missing ? { missing: "1" } : {}) });
    api<Data>(`/admin/translations/strings?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [ns, q, missing]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const save = async (namespace: string, key: string, locale: string) => {
    const id = `${namespace}.${key}:${locale}`;
    try {
      await api("/admin/translations/strings", { method: "PUT", body: { namespace, key, locale, value: edits[id] ?? "" } });
      toast("Saved");
      setEdits(({ [id]: _, ...rest }) => rest);
      load();
    } catch (e) {
      toast(errorText(e), true);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Interface translations</h1>
          <p>Buttons, labels and messages used across the website. Page content is translated in the page editor.</p>
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {data ? (
        <p className="muted">Completeness: {data.locales.map((l) => `${l.toUpperCase()} ${data.completeness[l]}%`).join(" · ")}</p>
      ) : null}
      <div className="toolbar">
        <input type="search" aria-label="Search translations" placeholder="Search key or text…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Group" value={ns} onChange={(e) => setNs(e.target.value)}>
          <option value="">All groups</option>
          {data?.namespaces.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={missing} onChange={(e) => setMissing(e.target.checked)} /> Only missing</label>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty title="Nothing to show">{missing ? "Every text is translated." : "No texts match."}</Empty></div> : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th scope="col">Key</th>
                {data.locales.map((l) => <th key={l} scope="col">{l.toUpperCase()}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.items.map((i) => (
                <tr key={`${i.namespace}.${i.key}`}>
                  <td className="mono small" style={{ whiteSpace: "nowrap" }}>{i.namespace}.{i.key}</td>
                  {data.locales.map((l) => {
                    const id = `${i.namespace}.${i.key}:${l}`;
                    const value = edits[id] ?? i.values[l] ?? "";
                    const changed = id in edits;
                    return (
                      <td key={l} style={{ minWidth: 260 }}>
                        <div style={{ display: "flex", gap: 6 }}>
                          <input
                            type="text"
                            lang={l}
                            aria-label={`${i.namespace}.${i.key} (${l.toUpperCase()})`}
                            value={value}
                            disabled={!editable}
                            aria-invalid={!value ? true : undefined}
                            onChange={(e) => setEdits({ ...edits, [id]: e.target.value })}
                            onKeyDown={(e) => e.key === "Enter" && changed && save(i.namespace, i.key, l)}
                          />
                          {changed ? <button className="btn btn-primary btn-sm" onClick={() => save(i.namespace, i.key, l)}>Save</button> : null}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

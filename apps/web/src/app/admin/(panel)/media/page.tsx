"use client";
import { useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { MediaBrowser, type MediaItem } from "@/components/admin/MediaPicker";
import { Alert, Dialog, fmtDate, TextField, useConfirm, useToast } from "@/components/admin/ui";

export default function MediaPage() {
  const can = useCan();
  const toast = useToast();
  const askConfirm = useConfirm();
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const [alt, setAlt] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  const open = (m: MediaItem) => {
    setSelected(m);
    setAlt({ nl: m.altText?.nl ?? "", en: m.altText?.en ?? "" });
    setError("");
  };
  const saveAlt = async () => {
    try {
      await api(`/admin/media/${selected!.id}`, { method: "PUT", body: { altText: alt } });
      toast("Alt text saved");
      setSelected(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const remove = async () => {
    if (!(await askConfirm({ title: "Delete file?", message: <p><strong>{selected!.originalName}</strong> is deleted from the media library.</p>, confirmLabel: "Delete", tone: "danger" }))) return;
    try {
      await api(`/admin/media/${selected!.id}`, { method: "DELETE" });
      toast("File deleted");
      setSelected(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast("Address copied");
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Media library</h1>
        </div>
      </div>
      <div className="card">
        <MediaBrowser key={version} onSelect={open} />
      </div>
      <Dialog open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.originalName ?? ""} wide footer={selected ? <>
        {can("media.delete") ? <button className="btn btn-danger" onClick={remove} style={{ marginRight: "auto" }}>Delete</button> : null}
        <button className="btn btn-secondary" onClick={() => setSelected(null)}>Close</button>
        {can("media.edit") ? <button className="btn btn-primary" onClick={saveAlt}>Save</button> : null}
      </> : null}>
        {selected ? (
          <div className="grid grid-2">
            <div>
              {selected.mimeType.startsWith("image/") ? <img src={selected.variants?.["960"] ?? selected.url} alt="" style={{ width: "100%", borderRadius: 8, border: "1px solid var(--color-border)" }} /> : <p><a href={selected.url} target="_blank" rel="noopener">Open document ↗</a></p>}
              <dl className="small" style={{ marginTop: 12 }}>
                <dt className="muted">Type</dt><dd>{selected.mimeType}{selected.width ? ` · ${selected.width}×${selected.height}` : ""} · {Math.round(selected.sizeBytes / 1024)} KB</dd>
                <dt className="muted">Uploaded</dt><dd>{fmtDate(selected.createdAt)}</dd>
              </dl>
            </div>
            <div>
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <div className="field">
                <span className="label">Address</span>
                <div style={{ display: "flex", gap: 6 }}>
                  <input type="text" readOnly value={selected.variants?.["1600"] ?? selected.url} aria-label="File address" />
                  <button className="btn btn-secondary btn-sm" onClick={() => copy(selected.variants?.["1600"] ?? selected.url)}>Copy</button>
                </div>
              </div>
              {selected.mimeType.startsWith("image/") ? (
                <>
                  <TextField label="Alternative text (NL)" value={alt.nl ?? ""} max={200} onChange={(nl) => setAlt({ ...alt, nl })} />
                  <TextField label="Alternative text (EN)" value={alt.en ?? ""} max={200} onChange={(en) => setAlt({ ...alt, en })} hint="Describe what the image shows. Leave empty for decorative images." />
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}

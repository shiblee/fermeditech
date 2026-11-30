"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Icon } from "../Icon";
import { Dialog, Empty, Pagination, SkeletonRows, useToast } from "./ui";

export interface MediaItem {
  id: string;
  url: string;
  originalName: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  altText: Record<string, string> | null;
  variants: Record<string, string> | null;
  createdAt: string;
}

export function MediaBrowser({ onSelect, selectedId, type }: { onSelect?: (m: MediaItem) => void; selectedId?: string; type?: "image" | "pdf" }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: MediaItem[]; total: number; pageCount: number } | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), pageSize: "24", ...(q ? { q } : {}), ...(type ? { type } : {}) });
    api(`/admin/media?${qs}`).then(setData).catch((e) => toast(errorText(e), true));
  }, [page, q, type, toast]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const upload = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    setUploading(true);
    try {
      const m = await api<MediaItem>("/admin/media", { form });
      toast(`Uploaded ${m.originalName}`);
      load();
      onSelect?.(m);
    } catch (e) {
      toast(errorText(e), true);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <div className="toolbar">
        <input type="search" placeholder="Search files…" aria-label="Search files" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <label className="btn btn-primary btn-sm" style={{ cursor: "pointer" }}>
          <Icon name="plus" />
          {uploading ? "Uploading…" : "Upload"}
          <input type="file" accept={type === "pdf" ? "application/pdf" : type === "image" ? "image/*" : "image/*,application/pdf"} className="visually-hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} disabled={uploading} />
        </label>
        <span className="muted small">Images (JPEG, PNG, WebP, AVIF, GIF) max 15 MB · PDF max 50 MB · images are re-encoded and stripped of location data</span>
      </div>
      {!data ? <SkeletonRows rows={3} /> : data.items.length === 0 ? <Empty icon="clipboard" title="No files yet">Upload the first file.</Empty> : (
        <>
          <div className="media-grid">
            {data.items.map((m) => (
              <button key={m.id} type="button" className="media-tile" aria-pressed={selectedId === m.id} onClick={() => onSelect?.(m)}>
                <span className="media-thumb">
                  {m.mimeType.startsWith("image/") ? <img src={m.variants?.["480"] ?? m.url} alt="" loading="lazy" /> : <Icon name="book" />}
                </span>
                <span className="media-meta">
                  <strong>{m.originalName}</strong>
                  <span className="muted">{m.width ? `${m.width}×${m.height} · ` : ""}{Math.round(m.sizeBytes / 1024)} KB</span>
                </span>
              </button>
            ))}
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}

/** Image field: choose from the media library, with alt text. */
export function ImageField({ label, value, onChange, locale }: { label: string; value: { url: string; alt: string } | null; onChange: (v: { url: string; alt: string } | null) => void; locale: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="field">
      <span className="label">{label}</span>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <div className="media-thumb" style={{ width: 120, borderRadius: 8, border: "1px solid var(--color-border)" }}>
          {value?.url ? <img src={value.url} alt="" /> : <Icon name="clipboard" />}
        </div>
        <div className="btn-row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>{value ? "Replace" : "Choose image"}</button>
          {value ? <button type="button" className="btn btn-danger btn-sm" onClick={() => onChange(null)}>Remove</button> : null}
        </div>
      </div>
      {value ? (
        <>
          <label className="small" htmlFor={`${label}-alt`} style={{ marginTop: 8 }}>Alternative text ({locale.toUpperCase()})</label>
          <input id={`${label}-alt`} type="text" value={value.alt} maxLength={200} onChange={(e) => onChange({ ...value, alt: e.target.value })} placeholder="Describe the image for screen-reader users; leave empty if decorative" />
        </>
      ) : null}
      <Dialog open={open} onClose={() => setOpen(false)} title="Choose image" wide>
        <MediaBrowser
          type="image"
          onSelect={(m) => {
            onChange({ url: m.variants?.["1600"] ?? m.url, alt: m.altText?.[locale] ?? "" });
            setOpen(false);
          }}
        />
      </Dialog>
    </div>
  );
}

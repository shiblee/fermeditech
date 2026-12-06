"use client";
// Browse for a file and upload it straight away (no media library list). Shows the chosen file's name.
import { useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useToast } from "./ui";

export function FileUpload({ fileName, onUploaded, visibility = "PUBLIC", accept = "application/pdf" }: {
  fileName?: string; onUploaded: (id: string, name: string) => void; visibility?: "PUBLIC" | "PRIVATE"; accept?: string;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div className="field">
      <span className="label" style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>File</span>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <label className="btn btn-secondary" style={{ cursor: busy ? "wait" : "pointer" }}>
          {busy ? "Uploading…" : fileName ? "Choose another file" : "Browse…"}
          <input type="file" accept={accept} className="visually-hidden" disabled={busy} onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            const form = new FormData();
            form.append("file", file);
            form.append("visibility", visibility);
            setBusy(true);
            try {
              const m = await api<{ id: string; originalName: string }>("/admin/media", { form });
              onUploaded(m.id, m.originalName);
            } catch (err) {
              toast(errorText(err), true);
            } finally {
              setBusy(false);
            }
          }} />
        </label>
        <span className="small">{fileName ? <>✓ {fileName}</> : <span className="muted">No file chosen (PDF)</span>}</span>
      </div>
    </div>
  );
}

"use client";
// Shared parts of the admin screens for the customer portal: file upload/picker and small helpers.
import { useEffect, useRef, useState, useId } from "react";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { SelectField, useToast } from "./ui";

export interface FileRef { id: string; name: string; mimeType: string; url: string }

export const JOB_STATUSES = [
  { value: "PLANNED", label: "Planned" }, { value: "PICKED_UP", label: "Picked up" }, { value: "IN_REPAIR", label: "In repair" }, { value: "DELIVERED", label: "Delivered" },
];
export const INVOICE_STATUSES = [{ value: "NONE", label: "No invoice yet" }, { value: "OPEN", label: "Open (Openstaand)" }, { value: "PAID", label: "Paid (Voldaan)" }];
export const STATUS_TONE: Record<string, string> = { PLANNED: "badge-neutral", PICKED_UP: "badge-info", IN_REPAIR: "badge-warning", DELIVERED: "badge-success" };
export const INVOICE_TONE: Record<string, string> = { NONE: "badge-neutral", OPEN: "badge-warning", PAID: "badge-success" };
export const label = (list: { value: string; label: string }[], v: string) => list.find((x) => x.value === v)?.label ?? v;

/** 2026-05-20 → 20-05-2026 */
export const fmtDay = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("-") : "—");

/** Field errors from an API validation error, or null for other errors. */
/** Shortest customer-portal password the admin may set (the server checks the same). */
export const PASSWORD_MIN = 8;

/** An easy-to-read password: 10 letters and digits, without look-alikes such as 0/O and 1/l. */
export function makePassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

/** Password box with a Generate button on the same line; hint and error below both. */
export function PasswordField({ value, onChange, hint, error, required }: { value: string; onChange: (v: string) => void; hint?: string; error?: string; required?: boolean }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>Password{required ? <span className="req-star" aria-hidden="true"> *</span> : null}</label>
      <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
        <input id={id} type="text" value={value} required={required} maxLength={100} autoComplete="off" spellCheck={false} style={{ flex: 1, minWidth: 0 }}
          aria-invalid={error ? true : undefined} aria-describedby={[hint ? `${id}-h` : "", error ? `${id}-e` : ""].filter(Boolean).join(" ") || undefined}
          onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="btn btn-secondary" onClick={() => onChange(makePassword())}>Generate</button>
      </div>
      {hint ? <span className="hint" id={`${id}-h`}>{hint}</span> : null}
      {error ? <span className="error" id={`${id}-e`}>{error}</span> : null}
    </div>
  );
}

export function fieldErrorsOf(e: unknown): Record<string, string> | null {
  const details = e instanceof ApiError ? (e.details as { path: string; message: string }[] | undefined) : undefined;
  return details?.length ? Object.fromEntries(details.map((d) => [d.path, d.message])) : null;
}

/** Uploads a private file of a customer, or with accountId of a personal account. */
export function uploadCustomerFile(customerId: string, file: File, accountId?: string) {
  const form = new FormData();
  form.append("file", file);
  return api<FileRef>(accountId ? `/admin/customer-accounts/${accountId}/files` : `/admin/customers/${customerId}/files`, { form });
}

/** A strong random password that meets the rules (shown once so the admin can pass it on). */
export function generatePassword() {
  const sets = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!?#-+="];
  const pick = (chars: string) => chars[crypto.getRandomValues(new Uint32Array(1))[0]! % chars.length]!;
  const all = sets.join("");
  const chars = [...sets.map(pick), ...Array.from({ length: 12 }, () => pick(all))];
  for (let i = chars.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1); [chars[i], chars[j]] = [chars[j]!, chars[i]!]; }
  return chars.join("");
}

/** Shows the current file (link), with upload / replace / remove. */
export function FilePicker({ customerId, accountId, value, onChange, accept = "application/pdf,image/jpeg,image/png,image/webp", label, image }: {
  customerId: string; accountId?: string; value: FileRef | null; onChange: (f: FileRef | null) => void; accept?: string; label: string; image?: boolean;
}) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (file: File) => {
    setBusy(true);
    try { onChange(await uploadCustomerFile(customerId, file, accountId)); } catch (e) { toast(errorText(e), true); } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="field">
      <span style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>{label}</span>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {value ? (
          image ? <img src={value.url} alt="" style={{ width: 96, height: 72, objectFit: "contain", background: "#fff", border: "1px solid var(--color-border)", borderRadius: 6 }} />
            : <a href={value.url} target="_blank" rel="noreferrer" className="small" style={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value.name}</a>
        ) : <span className="small muted">No file</span>}
        <label className="btn btn-secondary btn-sm" style={{ cursor: busy ? "wait" : "pointer" }}>
          {busy ? "Uploading…" : value ? "Replace" : "Upload"}
          <input ref={input} type="file" accept={accept} className="visually-hidden" disabled={busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
        {value ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>Remove</button> : null}
      </div>
    </div>
  );
}

/** A company that customers belong to (admin → Companies). */
export interface Company { id: string; name: string; logoId: string | null; logo: { small: string } | null; customers: number }

/** The companies, by name (null while loading). */
export function useCompanies(): Company[] | null {
  const [items, setItems] = useState<Company[] | null>(null);
  useEffect(() => { api<{ items: Company[] }>("/admin/companies").then((r) => setItems(r.items)).catch(() => setItems([])); }, []);
  return items;
}

/** Picks the customer's company ("" = none). */
export function CompanyField({ value, onChange, companies }: { value: string; onChange: (v: string) => void; companies: Company[] | null }) {
  return (
    <SelectField label="Company" keepOrder value={value} onChange={onChange} disabled={!companies}
      options={[{ value: "", label: companies ? "No company" : "Loading…" }, ...(companies ?? []).map((c) => ({ value: c.id, label: c.name }))]}
      hint={companies && !companies.length ? "No companies yet: add one under Companies." : undefined} />
  );
}

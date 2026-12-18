"use client";
import { Children, createContext, isValidElement, useCallback, useContext, useEffect, useId, useRef, useState, type ReactElement, type ReactNode, type SelectHTMLAttributes } from "react";
import { Icon } from "../Icon";

/* ───── Toasts ───── */
interface Toast { id: number; text: string; error?: boolean }
const ToastCtx = createContext<(text: string, error?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, error = false) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, error }]);
    // Errors stay until dismissed (WCAG: enough time to read).
    if (!error) setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast${t.error ? " error" : ""}`} role={t.error ? "alert" : undefined}>
            <span>{t.text}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>×</button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ───── Dialog (native <dialog>: focus trap, Esc, return focus) ───── */
export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={wide ? "wide" : undefined} aria-labelledby={titleId} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {open ? (
        <>
          <div className="dialog-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
          </div>
          <div className="dialog-body">{children}</div>
          {footer ? <div className="dialog-foot">{footer}</div> : null}
        </>
      ) : null}
    </dialog>
  );
}

/* ───── Confirmation pop-up ───── */
export interface ConfirmOptions { title: string; message: ReactNode; confirmLabel?: string; cancelLabel?: string; tone?: "primary" | "success" | "danger" }
const ConfirmCtx = createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false);

/** Provides `useConfirm()`: a styled confirmation pop-up (instead of the browser's confirm box). */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const ask = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setReq({ ...o, resolve })), []);
  const done = (ok: boolean) => { req?.resolve(ok); setReq(null); };
  const tone = req?.tone ?? "primary";
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Dialog open={Boolean(req)} onClose={() => done(false)} title={req?.title ?? ""} footer={<>
        <button type="button" className="btn btn-secondary" onClick={() => done(false)}>{req?.cancelLabel ?? "Cancel"}</button>
        <button type="button" className={`btn btn-${tone}`} onClick={() => done(true)} autoFocus>{req?.confirmLabel ?? "Confirm"}</button>
      </>}>
        <div className="confirm-body">
          <span className={`confirm-icon confirm-icon-${tone}`} aria-hidden="true"><Icon name={tone === "danger" ? "alert" : tone === "success" ? "check" : "info"} /></span>
          <div>{req?.message}</div>
        </div>
      </Dialog>
    </ConfirmCtx.Provider>
  );
}
/** `const confirm = useConfirm(); if (await confirm({ title, message })) …` */
export const useConfirm = () => useContext(ConfirmCtx);

/** A "Sign out" button that asks first, in a pop-up. Used by the admin panel, the manufacturer area and the customer portal. */
export function SignOutButton({ onSignOut, label = "Sign out", title = "Sign out?", message = "Are you sure you want to sign out?", cancelLabel = "Cancel" }: {
  onSignOut: () => Promise<void> | void; label?: string; title?: string; message?: ReactNode; cancelLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { await onSignOut(); } finally { setBusy(false); } };
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>{label}</button>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} title={title} footer={<>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setOpen(false)}>{cancelLabel}</button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={go} autoFocus>{label}</button>
      </>}>
        <div className="confirm-body">
          <span className="confirm-icon confirm-icon-primary" aria-hidden="true"><Icon name="logout" /></span>
          <div>{message}</div>
        </div>
      </Dialog>
    </>
  );
}

/* ───── Form fields ───── */
export function TextField({ label, value, onChange, hint, max, multiline, type = "text", required, error, placeholder, rows, dir }: {
  label: string; value: string; onChange: (v: string) => void; hint?: string; max?: number; multiline?: boolean; type?: string; required?: boolean; error?: string; placeholder?: string; rows?: number; dir?: string;
}) {
  value = value ?? ""; // older saved data can lack a field
  const id = useId();
  const describedBy = [hint ? `${id}-h` : "", error ? `${id}-e` : ""].filter(Boolean).join(" ") || undefined;
  const common = { id, value, required, placeholder, dir, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy };
  return (
    <div className="field">
      <label htmlFor={id}>{label}{required ? <span className="req-star" aria-hidden="true"> *</span> : null}</label>
      {multiline ? (
        <textarea {...common} rows={rows ?? 3} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input {...common} type={type} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint ? <span className="hint" id={`${id}-h`}>{hint}</span> : null}
      {max ? <span className={`counter${value.length > max ? " over" : ""}`}>{value.length}/{max}</span> : null}
      {error ? <span className="error" id={`${id}-e`}>{error}</span> : null}
    </div>
  );
}

/** Sorts drop-down options alphabetically (numbers naturally: 0, 9, 21); an empty-value option ("All…", "Choose…", "None") stays first. */
export function sortOptions<T extends { value: string; label: string }>(options: T[]): T[] {
  const blank = options.filter((o) => o.value === "");
  const rest = options.filter((o) => o.value !== "").sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true, sensitivity: "base" }));
  return [...blank, ...rest];
}
/** Sorts any list by a text, alphabetically (for plain <select> drop-downs built from data). */
export const alpha = <T,>(items: readonly T[], text: (x: T) => string): T[] => [...items].sort((a, b) => text(a).localeCompare(text(b), "en", { numeric: true, sensitivity: "base" }));

/** Text of an <option>'s children, for sorting. */
const textOf = (n: ReactNode): string => typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(textOf).join("") : isValidElement<{ children?: ReactNode }>(n) ? textOf(n.props.children) : "";

/** A plain <select> whose options are shown in alphabetical order (an empty-value option such as "All…" stays first).
 *  Pass keepOrder for lists with a fixed order, such as workflow statuses. */
export function Select({ keepOrder, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { keepOrder?: boolean }) {
  const items = Children.toArray(children) as ReactElement<{ value?: string | number; children?: ReactNode }>[];
  const sorted = keepOrder ? items : [
    ...items.filter((o) => isValidElement(o) && String(o.props.value ?? "") === ""),
    ...items.filter((o) => !(isValidElement(o) && String(o.props.value ?? "") === "")).sort((a, b) => textOf(a.props?.children).localeCompare(textOf(b.props?.children), "en", { numeric: true, sensitivity: "base" })),
  ];
  return <select {...props}>{sorted}</select>;
}

/** A labelled drop-down. Options are shown in alphabetical order; pass keepOrder for lists with a fixed order (e.g. workflow statuses). */
export function SelectField({ label, value, onChange, options, hint, disabled, keepOrder }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; hint?: string; disabled?: boolean; keepOrder?: boolean }) {
  const id = useId();
  const shown = keepOrder ? options : sortOptions(options);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-describedby={hint ? `${id}-h` : undefined}>
        {shown.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {hint ? <span className="hint" id={`${id}-h`}>{hint}</span> : null}
    </div>
  );
}

/**
 * Dropdown where several options can be ticked, for list filters. Nothing ticked means "all".
 * Each option can show a count (how many rows match it). Options are listed alphabetically unless `keepOrder`.
 */
export function MultiSelect({ label, allLabel, options, value, onChange, keepOrder }: {
  label: string;
  allLabel: string;
  options: { value: string; label: string; count?: number }[];
  value: string[];
  onChange: (v: string[]) => void;
  keepOrder?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const list = keepOrder ? options : sortOptions(options);
  const picked = list.filter((o) => value.includes(o.value));
  const summary = picked.length === 0 ? allLabel : picked.length === 1 ? picked[0]!.label : `${label}: ${picked.length} selected`;
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className="multiselect" ref={ref}>
      <button type="button" className="multiselect-btn" aria-haspopup="true" aria-expanded={open} aria-controls={id} aria-label={`${label}: ${summary}`} onClick={() => setOpen(!open)} data-active={picked.length > 0 || undefined}>
        <span>{summary}</span><Icon name="chevronDown" />
      </button>
      {open ? (
        <div className="multiselect-menu" id={id} role="group" aria-label={label}>
          {list.map((o) => (
            <label key={o.value} className="multiselect-opt">
              <input type="checkbox" checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
              <span>{o.label}</span>
              {o.count !== undefined ? <span className="multiselect-count">{o.count}</span> : null}
            </label>
          ))}
          {value.length ? <button type="button" className="btn btn-ghost btn-sm multiselect-clear" onClick={() => onChange([])}>Clear</button> : null}
        </div>
      ) : null}
    </div>
  );
}

export function Checkbox({ label, checked, onChange, hint, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string; disabled?: boolean }) {
  return (
    <div>
      <label className="check" style={disabled ? { cursor: "not-allowed" } : undefined}>
        <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        {label}
      </label>
      {hint ? <div className="hint small muted" style={{ marginLeft: 26 }}>{hint}</div> : null}
    </div>
  );
}

export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return <span className="badge badge-missing">Missing</span>;
  const labels: Record<string, string> = { DRAFT: "Draft", IN_REVIEW: "In review", SCHEDULED: "Scheduled", PUBLISHED: "Published", ARCHIVED: "Archived" };
  return <span className={`badge badge-${status}`}>{labels[status] ?? status}</span>;
}

export function Tabs({ tabs, active, onChange, label }: { tabs: { id: string; label: ReactNode }[]; active: string; onChange: (id: string) => void; label: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === active}
          tabIndex={t.id === active ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            const i = tabs.findIndex((x) => x.id === active);
            if (e.key === "ArrowRight") onChange(tabs[(i + 1) % tabs.length]!.id);
            if (e.key === "ArrowLeft") onChange(tabs[(i - 1 + tabs.length) % tabs.length]!.id);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ page, pageCount, total, onPage }: { page: number; pageCount: number; total: number; onPage: (p: number) => void }) {
  return (
    <nav className="pagination" aria-label="Pagination">
      <span>{total} result{total === 1 ? "" : "s"} · page {page} of {pageCount}</span>
      <div className="btn-row">
        <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>Next</button>
      </div>
    </nav>
  );
}

export function Alert({ tone = "info", children }: { tone?: "info" | "warning" | "danger" | "success"; children: ReactNode }) {
  return (
    <div className={`alert alert-${tone}`} role={tone === "danger" ? "alert" : "status"}>
      <Icon name={tone === "success" ? "check" : tone === "info" ? "info" : "alert"} />
      <div>{children}</div>
    </div>
  );
}

export function Empty({ icon = "search", title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" style={{ display: "grid", gap: 12, padding: 16 }}>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ height: 22, width: `${90 - i * 7}%` }} />)}
    </div>
  );
}

export const fmtDate = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

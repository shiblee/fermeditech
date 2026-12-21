"use client";
// A searchable drop-down of customers (people and organisations): type part of a name or e-mail address, then
// pick with the mouse or with the arrow keys and Enter. Escape closes the list. Follows the WAI-ARIA combobox pattern.
import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface CustomerChoice { kind: "person" | "organization"; id: string; name: string; email: string; active: boolean; companyId?: string }

const keyOf = (c: CustomerChoice) => `${c.kind}:${c.id}`;

export function CustomerPicker({ choices, value, onChange, autoFocus, disabled, placeholder }: { choices: CustomerChoice[]; value: string; onChange: (v: string) => void; autoFocus?: boolean; disabled?: boolean; placeholder?: string }) {
  const id = useId();
  const selected = choices.find((c) => keyOf(c) === value) ?? null;
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const hits = choices.filter((c) => !needle || `${c.name} ${c.email}`.toLowerCase().includes(needle));
    // People first, then organisations; each alphabetical (as delivered).
    return [...hits.filter((c) => c.kind === "person"), ...hits.filter((c) => c.kind === "organization")];
  }, [choices, q]);

  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) { setOpen(false); setQ(""); } };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active, open]);

  const pick = (c: CustomerChoice) => { onChange(keyOf(c)); setQ(""); setOpen(false); };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, shown.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { if (open && shown[active]) { e.preventDefault(); pick(shown[active]); } }
    else if (e.key === "Escape") { setOpen(false); setQ(""); }
  };

  return (
    <div className="combo" ref={box}>
      <div className="combo-input">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        <input id={`${id}-in`} type="text" role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${id}-o${active}` : undefined} autoComplete="off" autoFocus={autoFocus}
          disabled={disabled} placeholder={selected ? selected.name : placeholder ?? "Search by name or e-mail…"} value={open ? q : selected?.name ?? q}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown={onKey} aria-label="Customer" />
        {selected && !open && !disabled ? (
          <button type="button" className="combo-clear" aria-label="Clear the customer" onClick={() => { onChange(""); setQ(""); setOpen(true); }}>×</button>
        ) : null}
      </div>
      {selected && !open ? <div className="combo-sub">{selected.kind === "person" ? selected.email : "Organisation"}{selected.active ? "" : " · blocked"}</div> : null}
      {open ? (
        <ul className="combo-list" id={`${id}-list`} role="listbox" ref={list} aria-label="Customers">
          {!shown.length ? <li className="combo-empty">No customer matches “{q}”.</li> : shown.map((c, i) => (
            <li key={keyOf(c)} id={`${id}-o${i}`} data-i={i} role="option" aria-selected={keyOf(c) === value}
              className={`combo-opt${i === active ? " active" : ""}`} onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); pick(c); }}>
              {i === 0 || shown[i - 1].kind !== c.kind ? <span className="combo-group">{c.kind === "person" ? "People" : "Organisations"}</span> : null}
              <span className="combo-avatar" aria-hidden="true">{c.kind === "person" ? c.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() : "🏢"}</span>
              <span className="combo-text"><strong>{c.name}</strong><small>{c.kind === "person" ? c.email : "Organisation"}{c.active ? "" : " · blocked"}</small></span>
              {keyOf(c) === value ? <span className="combo-check" aria-hidden="true">✓</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

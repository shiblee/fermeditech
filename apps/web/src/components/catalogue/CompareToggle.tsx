"use client";
// Product comparison selection, kept in localStorage (max 4) and shared via the compare URL.
import { useEffect, useState } from "react";

const KEY = "ft_compare";
const EVENT = "ft-compare-change";
const read = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]").slice(0, 4);
  } catch {
    return [];
  }
};
const write = (ids: string[]) => {
  localStorage.setItem(KEY, JSON.stringify(ids));
  window.dispatchEvent(new Event(EVENT));
};

function useCompare() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setIds(read());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return ids;
}

export function CompareToggle({ id, name, label, maxText }: { id: string; name: string; label: string; maxText: string }) {
  const ids = useCompare();
  const checked = ids.includes(id);
  const full = !checked && ids.length >= 4;
  return (
    <label className="compare-toggle" title={full ? maxText : undefined}>
      <input
        type="checkbox"
        checked={checked}
        disabled={full}
        onChange={() => write(checked ? ids.filter((x) => x !== id) : [...ids, id])}
        aria-describedby={full ? `cmp-max-${id}` : undefined}
      />
      {label}
      <span className="visually-hidden">: {name}</span>
      {full ? <span id={`cmp-max-${id}`} className="visually-hidden">{maxText}</span> : null}
    </label>
  );
}

export function CompareBar({ compareBase, labels }: { compareBase: string; labels: { selected: string; compare: string; clear: string } }) {
  const ids = useCompare();
  if (ids.length === 0) return null;
  return (
    <div className="compare-bar" role="region" aria-label={labels.compare}>
      <span aria-live="polite">{labels.selected.replace("{n}", String(ids.length))}</span>
      <a className={`btn btn-white btn-sm${ids.length < 2 ? " is-disabled" : ""}`} href={ids.length >= 2 ? `${compareBase}?ids=${ids.join(",")}` : undefined} aria-disabled={ids.length < 2}>
        {labels.compare}
      </a>
      <button type="button" className="btn btn-ghost-light btn-sm" onClick={() => write([])}>{labels.clear}</button>
    </div>
  );
}

export function CompareRemove({ id, label, compareBase }: { id: string; label: string; compareBase: string }) {
  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      onClick={() => {
        const next = read().filter((x) => x !== id);
        write(next);
        const current = new URLSearchParams(location.search).get("ids")?.split(",").filter((x) => x !== id) ?? next;
        location.href = `${compareBase}?ids=${current.join(",")}`;
      }}
    >
      {label}
    </button>
  );
}

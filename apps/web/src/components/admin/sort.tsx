"use client";
// Sortable table columns, shared by the admin, manufacturer and customer screens.
// A click on a column header sorts by that column (A→Z / oldest first), a second click reverses it,
// a third click goes back to the list's normal order.
// - Lists that come in pages from the server send `sort` as a query value ("name" or "-name" for
//   descending): the server sorts the whole list, not only the page on screen.
// - Lists that arrive whole are sorted in the browser with `sortRows`.
import { useCallback, useState, type ReactNode, type ThHTMLAttributes } from "react";

export interface SortState { key: string; dir: "asc" | "desc" }
export interface Sorter { sort: SortState | null; toggle: (key: string) => void; param: string | null }

/** Holds the sort of one table. `onChange` runs after each click (e.g. to go back to page 1). */
export function useSort(initial: SortState | null = null, onChange?: () => void): Sorter {
  const [sort, setSort] = useState<SortState | null>(initial);
  const toggle = useCallback((key: string) => {
    setSort((s) => (!s || s.key !== key ? { key, dir: "asc" } : s.dir === "asc" ? { key, dir: "desc" } : initial));
    onChange?.();
  }, [initial, onChange]);
  return { sort, toggle, param: sort ? (sort.dir === "desc" ? "-" : "") + sort.key : null };
}

type Value = string | number | boolean | null | undefined | Date;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const comparable = (v: Value): number | string | null => {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return v.getTime();
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) { const t = Date.parse(v); if (!Number.isNaN(t)) return t; }
  return v;
};

/** Sorts rows in the browser. Empty values always go last. */
export function sortRows<T>(rows: readonly T[], sort: SortState | null, by: Record<string, (row: T) => Value>): T[] {
  const get = sort ? by[sort.key] : undefined;
  if (!sort || !get) return [...rows];
  const sign = sort.dir === "desc" ? -1 : 1;
  return rows
    .map((row, i) => ({ row, i, v: comparable(get(row)) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) return a.v === b.v ? a.i - b.i : a.v === null ? 1 : -1;
      const c = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : collator.compare(String(a.v), String(b.v));
      return c === 0 ? a.i - b.i : c * sign;
    })
    .map((x) => x.row);
}

/** A column header that sorts the table when clicked. */
export function SortTh({ s, k, children, ...rest }: { s: Sorter; k: string; children: ReactNode } & ThHTMLAttributes<HTMLTableCellElement>) {
  const dir = s.sort?.key === k ? s.sort.dir : null;
  return (
    <th {...rest} aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"}>
      <button type="button" className={`th-sort${dir ? " is-sorted" : ""}`} onClick={() => s.toggle(k)}>
        {children}
        <svg className="th-sort-icon" viewBox="0 0 10 14" width="8" height="12" aria-hidden="true">
          <path d="M5 1 9 5.5H1z" className={dir === "asc" ? "on" : ""} />
          <path d="M5 13 1 8.5h8z" className={dir === "desc" ? "on" : ""} />
        </svg>
      </button>
    </th>
  );
}

"use client";
// On small screens the filter panel collapses into a drawer once JavaScript is available.
// Without JavaScript the filters simply stay visible above the results.
import { useEffect, useState } from "react";
import { Icon } from "../Icon";

export function FilterToggle({ label, closeLabel }: { label: string; closeLabel: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const panel = document.getElementById("catalogue-filters");
    panel?.classList.add("js-collapsible");
    panel?.setAttribute("data-open", String(open));
  }, [open]);
  return (
    <button type="button" className="btn btn-secondary btn-sm filter-toggle" aria-expanded={open} aria-controls="catalogue-filters" onClick={() => setOpen((o) => !o)}>
      <Icon name={open ? "close" : "menu"} />
      {open ? closeLabel : label}
    </button>
  );
}

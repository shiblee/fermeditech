"use client";
// On small screens the filter panel is a drawer: collapsed from the first frame when JavaScript is on
// (the "js" class set by the layout's pre-paint script). Without JavaScript the filters stay visible.
import { useEffect, useState } from "react";
import { Icon } from "../Icon";

export function FilterToggle({ label, closeLabel }: { label: string; closeLabel: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const panel = document.getElementById("catalogue-filters");
    panel?.setAttribute("data-open", String(open));
  }, [open]);
  return (
    <button type="button" className="btn btn-secondary btn-sm filter-toggle" aria-expanded={open} aria-controls="catalogue-filters" onClick={() => setOpen((o) => !o)}>
      <Icon name={open ? "close" : "menu"} />
      {open ? closeLabel : label}
    </button>
  );
}

"use client";
// Disclosure-pattern navigation (WAI-ARIA): buttons with aria-expanded, Esc closes,
// works with keyboard and touch, no hover-only menus.
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { MenuItem } from "@/lib/types";
import { Icon } from "../Icon";

export function MainNav({ items, label, menuLabel, closeLabel }: { items: MenuItem[]; label: string; menuLabel: string; closeLabel: string }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    setOpen(false);
    setExpanded(null);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (expanded) {
          const trigger = navRef.current?.querySelector<HTMLButtonElement>(`[aria-controls="sub-${expanded}"]`);
          setExpanded(null);
          trigger?.focus();
        } else setOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setExpanded(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [expanded]);

  const isCurrent = (href: string | null) => (href ? (href === pathname ? "page" : undefined) : undefined);

  return (
    <>
      <button
        type="button"
        className="btn btn-secondary btn-sm menu-toggle"
        aria-expanded={open}
        aria-controls="main-nav"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name={open ? "close" : "menu"} />
        {open ? closeLabel : menuLabel}
      </button>
      <nav id="main-nav" className="main-nav" aria-label={label} data-open={open} ref={navRef}>
        <ul>
          {items.map((item) =>
            item.children.length ? (
              <li key={item.id} className="nav-item">
                <button
                  type="button"
                  className="nav-trigger"
                  aria-expanded={expanded === item.id}
                  aria-controls={`sub-${item.id}`}
                  onClick={() => setExpanded((e) => (e === item.id ? null : item.id))}
                >
                  {item.label}
                  <Icon name="chevronDown" />
                </button>
                <ul id={`sub-${item.id}`} className="dropdown" hidden={expanded !== item.id}>
                  {item.href ? (
                    <li>
                      <a href={item.href} aria-current={isCurrent(item.href)}>{item.label}</a>
                    </li>
                  ) : null}
                  {item.children.map((c) => (
                    <li key={c.id}>
                      <a href={c.href ?? "#"} aria-current={isCurrent(c.href)} {...(c.external ? { rel: "noopener noreferrer", target: "_blank" } : {})}>
                        {c.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
            ) : (
              <li key={item.id}>
                <a className="nav-link" href={item.href ?? "#"} aria-current={isCurrent(item.href)} {...(item.external ? { rel: "noopener noreferrer", target: "_blank" } : {})}>
                  {item.label}
                </a>
              </li>
            ),
          )}
        </ul>
      </nav>
    </>
  );
}

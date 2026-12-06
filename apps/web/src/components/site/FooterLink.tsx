"use client";
// A footer menu link that is highlighted when it points to the page being viewed.
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function FooterLink({ href, external, children }: { href: string; external?: boolean; children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const path = href.split(/[?#]/)[0]!.replace(/\/$/, "");
  const here = pathname.replace(/\/$/, "");
  const current = !external && path !== "" && here === path;
  return (
    <a href={href} aria-current={current ? "page" : undefined} {...(external ? { rel: "noopener noreferrer", target: "_blank" } : {})}>
      {children}
    </a>
  );
}

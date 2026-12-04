"use client";
import type { ReactNode } from "react";
import { Wordmark } from "../site/Brand";

/** Centered card for the manufacturer sign-in pages (English). */
export function MfrAuthFrame({ children }: { children: ReactNode }) {
  return (
    <main className="auth-page" id="main">
      <div className="auth-card" style={{ width: "min(480px, 100%)" }}>
        <div className="brand" style={{ justifyContent: "space-between" }}>
          <Wordmark />
          <span style={{ fontWeight: 600, color: "var(--color-text-muted)", fontSize: ".9375rem" }}>Manufacturer portal</span>
        </div>
        {children}
      </div>
    </main>
  );
}

export const safeMfrNext = (next: string | null) => (next && next.startsWith("/manufacturer") && !next.startsWith("//") ? next : "/manufacturer");

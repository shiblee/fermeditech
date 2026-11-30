"use client";
import type { ReactNode } from "react";
import { LangCtx, translate, type PortalKey, type PortalLang } from "@/lib/portal-i18n";
import { Wordmark } from "../site/Brand";
import { LangToggle, useLangState } from "./PortalShell";

/** Centered card for the sign-in pages; children receive the current language and translator. */
export function AuthFrame({ children }: { children: (t: (k: PortalKey, v?: Record<string, string | number>) => string, lang: PortalLang) => ReactNode }) {
  const [lang, setLang] = useLangState();
  const t = (k: PortalKey, v?: Record<string, string | number>) => translate(lang, k, v);
  return (
    <LangCtx.Provider value={lang}>
      <main className="auth-page" id="main">
        <div className="auth-card" style={{ width: "min(480px, 100%)" }}>
          <div className="brand" style={{ justifyContent: "space-between" }}>
            <a href={`/${lang}`} aria-label="Fermeditech" style={{ textDecoration: "none" }}><Wordmark /></a>
            <LangToggle lang={lang} onChange={setLang} />
          </div>
          {children(t, lang)}
        </div>
      </main>
    </LangCtx.Provider>
  );
}

export const safeNext = (next: string | null) => (next && next.startsWith("/portal") && !next.startsWith("//") ? next : "/portal");

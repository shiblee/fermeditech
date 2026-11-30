"use client";
// Personal quotation link for customers without a portal account. The token is the only key; nothing is indexed.
import { use, useEffect, useState } from "react";
import { LangCtx, type PortalLang } from "@/lib/portal-i18n";
import { Wordmark } from "@/components/site/Brand";
import { SkeletonRows } from "@/components/admin/ui";
import { LangToggle } from "@/components/portal/PortalShell";
import { QuotationView, type CustomerQuotation } from "@/components/quote/QuotationView";

export default function PublicQuotation({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [q, setQ] = useState<CustomerQuotation | null>(null);
  const [lang, setLang] = useState<PortalLang>("nl");
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    fetch(`/api/public/quotations/${encodeURIComponent(token)}`).then(async (r) => {
      if (!r.ok) return setMissing(true);
      const data = await r.json();
      setQ(data); setLang(data.locale === "en" ? "en" : "nl");
    });
  }, [token]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return (
    <LangCtx.Provider value={lang}>
      <header className="topbar" style={{ position: "static" }}>
        <a href={`/${lang}`} style={{ textDecoration: "none" }}><Wordmark /></a>
        <div className="spacer" />
        <LangToggle lang={lang} onChange={setLang} />
      </header>
      <main className="content" id="main" style={{ maxWidth: 960, margin: "0 auto" }}>
        {missing ? (
          <div className="card"><h1>{lang === "en" ? "Quotation not found" : "Offerte niet gevonden"}</h1><p>{lang === "en" ? "This link is not valid. Please contact us." : "Deze link is niet geldig. Neem contact met ons op."}</p></div>
        ) : !q ? <SkeletonRows rows={8} /> : (
          <QuotationView q={q} pdfHref={`/api/public/quotations/${encodeURIComponent(token)}/pdf`} onDecide={async (body) => {
            const csrf = document.cookie.match(/(?:^|;\s*)ft_csrf=([^;]+)/)?.[1];
            const r = await fetch(`/api/public/quotations/${encodeURIComponent(token)}/decision`, { method: "POST", headers: { "content-type": "application/json", ...(csrf ? { "x-csrf-token": decodeURIComponent(csrf) } : {}) }, body: JSON.stringify(body) });
            if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message ?? "Error");
          }} />
        )}
      </main>
    </LangCtx.Provider>
  );
}

// Public certificate verification: employers and inspectors check that a certificate is genuine and valid.
import { headers } from "next/headers";
import { Icon } from "@/components/Icon";
import { Wordmark } from "@/components/site/Brand";

const API = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";
const T = {
  nl: { title: "Certificaatcontrole", VALID: "Geldig certificaat", EXPIRED: "Certificaat verlopen", REVOKED: "Certificaat ingetrokken", missing: "Dit certificaat is niet gevonden.", name: "Naam", course: "Training", completed: "Afgerond op", number: "Nummer", validUntil: "Geldig tot", noExpiry: "Geen vervaldatum" },
  en: { title: "Certificate check", VALID: "Valid certificate", EXPIRED: "Certificate expired", REVOKED: "Certificate revoked", missing: "This certificate was not found.", name: "Name", course: "Training", completed: "Completed on", number: "Number", validUntil: "Valid until", noExpiry: "No expiry date" },
};

export default async function VerifyCertificate({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const h = await headers();
  const lang = (h.get("cookie")?.match(/(?:^|;\s*)ft_lang=(nl|en)/)?.[1] ?? (/^\s*en\b/i.test(h.get("accept-language") ?? "") ? "en" : "nl")) as "nl" | "en";
  const t = T[lang];
  const res = await fetch(`${API}/api/public/training/certificates/${encodeURIComponent(token)}?locale=${lang}`, { cache: "no-store" });
  const c = res.ok ? await res.json() : null;
  const day = (d: string) => new Date(d).toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });
  return (
    <main className="auth-page" id="main">
      <div className="auth-card" style={{ width: "min(520px, 100%)" }}>
        <div className="brand"><Wordmark /></div>
        <h1>{t.title}</h1>
        {!c ? <div className="alert alert-danger" role="alert"><Icon name="alert" /><div>{t.missing}</div></div> : (
          <>
            <div className={`alert alert-${c.status === "VALID" ? "success" : "danger"}`} role="status"><Icon name={c.status === "VALID" ? "check" : "alert"} /><div><strong>{t[c.status as "VALID"]}</strong></div></div>
            <dl className="facts">
              <dt>{t.name}</dt><dd>{c.name}</dd>
              <dt>{t.course}</dt><dd>{c.course}</dd>
              <dt>{t.completed}</dt><dd>{day(c.completedOn)}</dd>
              <dt>{t.number}</dt><dd className="mono">{c.number}</dd>
              <dt>{t.validUntil}</dt><dd>{c.validUntil ? day(c.validUntil) : t.noExpiry}</dd>
            </dl>
          </>
        )}
      </div>
    </main>
  );
}

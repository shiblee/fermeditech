import Link from "next/link";

/**
 * Fermeditech wordmark in the logo colours: "Fer" + "tech" in logo blue, "medi" in logo red.
 * Rendered as text (sharp at every size, colours follow Admin → Branding). An uploaded logo
 * (Settings → Company → Logo URL) replaces it.
 */
export function Wordmark({ name = "Fermeditech", className }: { name?: string; className?: string }) {
  const m = /^(Fer)(medi)(tech)$/i.exec(name);
  return (
    <span className={`wordmark${className ? ` ${className}` : ""}`}>
      {m ? (
        <>
          <span className="wm-blue">{m[1]}</span>
          <span className="wm-red">{m[2]}</span>
          <span className="wm-blue">{m[3]}</span>
        </>
      ) : name}
    </span>
  );
}

/** The link's accessible name is its visible text (WCAG 2.5.3) plus a hidden, translated "home" hint. */
export function Brand({ locale, name, tagline, logoUrl, homeLabel }: { locale: string; name: string; tagline?: string; logoUrl?: string; homeLabel: string }) {
  return (
    <Link href={`/${locale}`} className="brand">
      {logoUrl ? (
        <img src={logoUrl} alt={name} height={40} className="brand-logo" />
      ) : (
        <span>
          <Wordmark name={name} />
          {tagline ? <small>{tagline}</small> : null}
        </span>
      )}
      <span className="visually-hidden"> ({homeLabel})</span>
    </Link>
  );
}

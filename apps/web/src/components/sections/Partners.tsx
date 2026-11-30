import type { Partner } from "@/lib/server-api";
import { MarqueeControl } from "./MarqueeControl";

/**
 * Partner logos. "marquee" scrolls slowly (pausable, stops on hover/focus, static when the visitor
 * prefers reduced motion — WCAG 2.2.2); "grid" is a calm static wall. Logos show in grey and
 * colour up on hover.
 */
export function PartnerLogos({ partners, style, title, intro, pauseLabels, compact }: {
  partners: Partner[];
  style: "marquee" | "grid";
  title?: string;
  intro?: string;
  pauseLabels: { pause: string; play: string };
  compact?: boolean;
}) {
  if (!partners.length) return null;
  const logo = (p: Partner, hidden = false) => {
    const img = <img src={p.logo.small} alt={hidden ? "" : p.name} loading="lazy" decoding="async" width={p.logo.width ?? 200} height={p.logo.height ?? 60} />;
    return p.url && !hidden ? <a href={p.url} target="_blank" rel="noopener noreferrer" className="partner-logo" title={p.name}>{img}</a> : <span className="partner-logo" title={hidden ? undefined : p.name}>{img}</span>;
  };
  const id = `partners-${compact ? "strip" : "block"}`;
  return (
    <section className={`partners${compact ? " partners-compact" : ""}`} aria-labelledby={title ? `${id}-h` : undefined} aria-label={title ? undefined : "Partners"}>
      <div className="container">
        {title || intro ? (
          <div className="partners-head">
            {title ? <h2 id={`${id}-h`}>{title}</h2> : null}
            {intro ? <p>{intro}</p> : null}
          </div>
        ) : null}
        {style === "grid" ? (
          <ul className="partner-grid">{partners.map((p) => <li key={p.id}>{logo(p)}</li>)}</ul>
        ) : (
          <div className="marquee" id={id}>
            <div className="marquee-track">
              <ul className="marquee-list">{partners.map((p) => <li key={p.id}>{logo(p)}</li>)}</ul>
              {/* Duplicate for a seamless loop; hidden from assistive technology. */}
              <ul className="marquee-list" aria-hidden="true">{partners.map((p) => <li key={p.id}>{logo(p, true)}</li>)}</ul>
            </div>
            <MarqueeControl target={id} labels={pauseLabels} />
          </div>
        )}
      </div>
    </section>
  );
}

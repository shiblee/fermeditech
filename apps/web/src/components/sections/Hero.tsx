"use client";
// Hero with optional slides. No autoplay (WCAG 2.2.2): slides change only on user action.
import { useState } from "react";
import { telHref } from "@/lib/format";
import { Icon } from "../Icon";

interface Slide {
  eyebrow: string;
  title: string;
  text: string;
  image: { url: string; alt: string } | null;
  mobileImage: { url: string; alt: string } | null;
  primaryCta: { label: string; href: string } | null;
  secondaryCta: { label: string; href: string } | null;
  isVisible: boolean;
}

/** asPageHeading: the hero title is the page's only <h1> (homepage); the level stays the same on every slide. */
export function Hero({ slides, emergencyPhone, emergencyLabel, asPageHeading = false }: { slides: Slide[]; emergencyPhone: string; emergencyLabel: string; asPageHeading?: boolean }) {
  const visible = slides.filter((s) => s.isVisible);
  const [index, setIndex] = useState(0);
  const slide = visible[index] ?? visible[0];
  if (!slide) return null;

  return (
    <section className="hero" aria-roledescription={visible.length > 1 ? "carousel" : undefined} aria-label={visible.length > 1 ? slide.title : undefined}>
      <div className="container-wide hero-grid">
        <div aria-live="polite">
          {slide.eyebrow ? <p className="eyebrow">{slide.eyebrow}</p> : null}
          {asPageHeading ? <h1>{slide.title}</h1> : <h2 className="h1-like" style={{ color: "#fff", fontSize: "clamp(2.25rem, 1.4rem + 3.2vw, 3.5rem)" }}>{slide.title}</h2>}
          {slide.text ? <p className="lead">{slide.text}</p> : null}
          <div className="hero-actions">
            {slide.primaryCta ? <a className="btn btn-white" href={slide.primaryCta.href}>{slide.primaryCta.label}<Icon name="arrowRight" /></a> : null}
            {slide.secondaryCta ? <a className="btn btn-ghost-light" href={slide.secondaryCta.href}>{slide.secondaryCta.label}</a> : null}
          </div>
          {visible.length > 1 ? (
            <div className="hero-dots" role="group" aria-label="Slides">
              {visible.map((s, i) => (
                <button key={i} type="button" aria-current={i === index ? "true" : undefined} aria-label={`${i + 1} / ${visible.length}: ${s.title}`} onClick={() => setIndex(i)} />
              ))}
            </div>
          ) : null}
        </div>
        <div className="hero-visual">
          {slide.image?.url ? (
            <picture>
              {slide.mobileImage?.url ? <source media="(max-width: 900px)" srcSet={slide.mobileImage.url} /> : null}
              <img src={slide.image.url} alt={slide.image.alt} width={800} height={840} fetchPriority="high" />
            </picture>
          ) : (
            <div className="hero-illustration" aria-hidden="true">
              <svg viewBox="0 0 400 400" fill="none">
                <circle cx="200" cy="200" r="150" stroke="rgba(255,255,255,.18)" strokeWidth="2" />
                <circle cx="200" cy="200" r="105" style={{ stroke: "color-mix(in srgb, var(--color-tech) 60%, transparent)" }} strokeWidth="2" strokeDasharray="6 10" />
                <circle cx="200" cy="200" r="60" style={{ fill: "color-mix(in srgb, var(--color-tech) 28%, transparent)" }} />
                <path d="M60 210h70l22-60 40 120 30-90 18 30h100" style={{ stroke: "var(--color-accent)" }} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="300" cy="110" r="14" fill="rgba(255,255,255,.85)" />
                <circle cx="326" cy="132" r="9" fill="rgba(255,255,255,.55)" />
                <circle cx="96" cy="300" r="11" style={{ fill: "var(--color-tech)" }} />
                <text x="292" y="115" fontSize="12" fontWeight="700" style={{ fill: "var(--color-navy)" }} fontFamily="sans-serif">O₂</text>
              </svg>
            </div>
          )}
          {emergencyPhone ? (
            <div className="hero-card">
              <span className="icon-circle"><Icon name="phone" /></span>
              <div>
                <strong>{emergencyLabel}</strong>
                <a href={telHref(emergencyPhone)}>{emergencyPhone}</a>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

"use client";
import { useState } from "react";

/** Pause/play for moving content (WCAG 2.2.2). */
export function MarqueeControl({ target, labels }: { target: string; labels: { pause: string; play: string } }) {
  const [paused, setPaused] = useState(false);
  return (
    <button
      type="button"
      className="marquee-toggle"
      aria-controls={target}
      aria-pressed={paused}
      onClick={() => {
        const next = !paused;
        setPaused(next);
        document.getElementById(target)?.setAttribute("data-paused", String(next));
      }}
    >
      <span aria-hidden="true">{paused ? "▶" : "❚❚"}</span>
      <span className="visually-hidden">{paused ? labels.play : labels.pause}</span>
    </button>
  );
}

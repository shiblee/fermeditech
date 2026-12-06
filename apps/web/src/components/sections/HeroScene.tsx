"use client";
// Decorative 3D scene for the homepage hero (shown when a slide has no photo): orbit rings with O₂ molecules turning
// in 3D around a glowing core with the heartbeat line, small O₂ bubbles rising at different depths, and a gentle tilt
// towards the pointer. CSS transforms only (no libraries). Respects "reduce motion" (a still scene, no tilt) and
// pauses while the hero is out of view. Hidden from assistive technology: it adds no information.
import { useEffect, useRef, type CSSProperties } from "react";

const ORBITS = [
  { tilt: -24, size: 94, speed: 26, molecules: [0, 180] },
  { tilt: 36, size: 80, speed: 19, molecules: [90] },
  { tilt: 96, size: 66, speed: 15, molecules: [270] },
];
const BUBBLES = [
  { x: 14, delay: 0, dur: 11, z: 60, s: 1 },
  { x: 78, delay: 3.5, dur: 13, z: -40, s: 0.8 },
  { x: 32, delay: 6, dur: 12, z: 20, s: 0.65 },
  { x: 64, delay: 8.5, dur: 10, z: 90, s: 0.9 },
];

export function HeroScene() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    // Pause the animation while the hero is scrolled out of view.
    const io = new IntersectionObserver(([e]) => el.classList.toggle("is-paused", !e?.isIntersecting), { threshold: 0 });
    io.observe(el);
    // Gentle tilt towards the pointer (not with reduced motion, not on touch-only devices).
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || !window.matchMedia("(hover: hover)").matches;
    const host = el.closest(".hero") as HTMLElement | null;
    let frame = 0;
    const onMove = (ev: PointerEvent) => {
      if (!host) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const dx = Math.max(-1, Math.min(1, (ev.clientX - (r.left + r.width / 2)) / (r.width * 1.2)));
        const dy = Math.max(-1, Math.min(1, (ev.clientY - (r.top + r.height / 2)) / (r.height * 1.2)));
        el.style.setProperty("--ry", `${dx * 12}deg`);
        el.style.setProperty("--rx", `${-dy * 10}deg`);
      });
    };
    const onLeave = () => { el.style.setProperty("--ry", "0deg"); el.style.setProperty("--rx", "0deg"); };
    if (!still && host) {
      host.addEventListener("pointermove", onMove);
      host.addEventListener("pointerleave", onLeave);
    }
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      host?.removeEventListener("pointermove", onMove);
      host?.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div className="hero-scene" ref={root} aria-hidden="true">
      <div className="hs-stage">
        <div className="hs-glow" />
        {ORBITS.map((o, i) => (
          <div key={i} className="hs-orbit" style={{ "--tilt": `${o.tilt}deg`, "--size": `${o.size}%` } as CSSProperties}>
            <div className="hs-spin" style={{ "--dur": `${o.speed}s` } as CSSProperties}>
              <div className={`hs-ring${i === 1 ? " is-dashed" : ""}`} />
              {o.molecules.map((a) => (
                <div key={a} className="hs-slot" style={{ "--a": `${a}deg` } as CSSProperties}>
                  <div className="hs-face"><span className="hs-mol"><i /><i /><b>O₂</b></span></div>
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="hs-core">
          <svg viewBox="0 0 260 120" fill="none">
            <path className="hs-pulse-track" d="M8 64h48l16-42 28 84 22-62 13 20h117" />
            <path className="hs-pulse" d="M8 64h48l16-42 28 84 22-62 13 20h117" pathLength={100} />
          </svg>
        </div>
        {BUBBLES.map((b, i) => (
          <span key={i} className="hs-bubble" style={{ "--x": `${b.x}%`, "--delay": `${b.delay}s`, "--dur": `${b.dur}s`, "--z": `${b.z}px`, "--s": b.s } as CSSProperties}>O₂</span>
        ))}
      </div>
    </div>
  );
}

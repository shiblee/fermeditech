// WCAG 2.2 contrast utilities used by the branding settings guard (docs/06 §1).

const HEX = /^#([0-9a-f]{6})$/i;

export function isHexColor(value: string): boolean {
  return HEX.test(value);
}

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const m = HEX.exec(hex);
  if (!m) throw new Error(`Invalid colour ${hex}`);
  const n = parseInt(m[1]!, 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

/** Darkens a colour in small steps until it reaches `target` contrast against `bg`. */
export function darkenToContrast(hex: string, bg: string, target: number): string {
  const n = parseInt(HEX.exec(hex)![1]!, 16);
  let [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  for (let i = 0; i < 100; i++) {
    const candidate = `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
    if (contrastRatio(candidate, bg) >= target) return candidate.toUpperCase();
    [r, g, b] = [r, g, b].map((c) => Math.max(0, Math.floor(c * 0.96))) as [number, number, number];
  }
  return "#000000";
}

export interface BrandColors {
  primary: string;
  navy: string;
  tech: string;
  /** Second brand colour (the red of the Fermeditech logo): highlights and the 24/7 call button. */
  accent: string;
}

/** Derived from the Fermeditech logo: blue #2890BA and red #D6323B (D20). */
export const DEFAULT_BRAND: BrandColors = { primary: "#1E7395", navy: "#0A2A3F", tech: "#2890BA", accent: "#D6323B" };

/** Mixes a colour with white; amount 0..1 is the share of white. Used for light tinted backgrounds. */
export function tint(hex: string, amount: number): string {
  const n = parseInt(HEX.exec(hex)![1]!, 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => mix(c).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

const WHITE = "#FFFFFF";
const BG = "#F6F9FC";

export interface ContrastIssue {
  pairing: string;
  ratio: number;
  required: number;
  suggestion: string;
}

/** Validates every text/UI pairing the design system uses with the brand colours. */
export function checkBrandContrast(c: BrandColors): ContrastIssue[] {
  const LIGHT = tint(c.tech, 0.9);
  const checks: Array<[string, string, string, number, keyof BrandColors]> = [
    ["White button text on primary", WHITE, c.primary, 4.5, "primary"],
    ["Primary link on white", c.primary, WHITE, 4.5, "primary"],
    ["Primary link on page background", c.primary, BG, 4.5, "primary"],
    ["Primary text on light-blue sections", c.primary, LIGHT, 4.5, "primary"],
    ["White text on navy (header/footer)", WHITE, c.navy, 4.5, "navy"],
    ["Tech-blue accents on white (UI graphics)", c.tech, WHITE, 3, "tech"],
    ["Accent text on white", c.accent, WHITE, 4.5, "accent"],
    ["White text on accent (24/7 button)", WHITE, c.accent, 4.5, "accent"],
    ["Accent text on page background", c.accent, BG, 4.5, "accent"],
  ];
  // One suggestion per colour that satisfies all of its pairings: darken against the hardest background.
  const hardest: Record<keyof BrandColors, string> = { primary: LIGHT, navy: WHITE, tech: WHITE, accent: BG };
  const issues: ContrastIssue[] = [];
  for (const [pairing, fg, bg, required, key] of checks) {
    const ratio = contrastRatio(fg, bg);
    if (ratio < required) {
      const target = key === "primary" || key === "accent" ? 4.5 : required;
      issues.push({ pairing, ratio, required, suggestion: darkenToContrast(c[key], hardest[key], target) });
    }
  }
  return issues;
}

/** Text-safe variant of the tech colour (used for any tech-blue text on white). */
export function techTextColor(tech: string): string {
  // Tech-blue text appears on white, on the page background and on light-blue sections: darken against the
  // darkest of these so it reads on all of them.
  const hardest = [WHITE, BG, tint(tech, 0.9)].sort((a, b) => luminance(a) - luminance(b))[0]!;
  return contrastRatio(tech, hardest) >= 4.5 ? tech.toUpperCase() : darkenToContrast(tech, hardest, 4.5);
}

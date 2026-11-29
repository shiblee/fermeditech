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
}

export const DEFAULT_BRAND: BrandColors = { primary: "#0756B5", navy: "#0A2540", tech: "#009FD9" };

const WHITE = "#FFFFFF";
const BG = "#F6F9FC";
const LIGHT = "#EAF4FF";

export interface ContrastIssue {
  pairing: string;
  ratio: number;
  required: number;
  suggestion: string;
}

/** Validates every text/UI pairing the design system uses with the brand colours. */
export function checkBrandContrast(c: BrandColors): ContrastIssue[] {
  const checks: Array<[string, string, string, number, keyof BrandColors]> = [
    ["White button text on primary", WHITE, c.primary, 4.5, "primary"],
    ["Primary link on white", c.primary, WHITE, 4.5, "primary"],
    ["Primary link on page background", c.primary, BG, 4.5, "primary"],
    ["Primary text on light-blue sections", c.primary, LIGHT, 4.5, "primary"],
    ["White text on navy (header/footer)", WHITE, c.navy, 4.5, "navy"],
    ["Tech-blue accents on white (UI graphics)", c.tech, WHITE, 3, "tech"],
  ];
  // One suggestion per colour that satisfies all of its pairings: darken against the hardest background.
  const hardest: Record<keyof BrandColors, string> = { primary: LIGHT, navy: WHITE, tech: WHITE };
  const issues: ContrastIssue[] = [];
  for (const [pairing, fg, bg, required, key] of checks) {
    const ratio = contrastRatio(fg, bg);
    if (ratio < required) {
      const target = key === "primary" ? 4.5 : required;
      issues.push({ pairing, ratio, required, suggestion: darkenToContrast(c[key], hardest[key], target) });
    }
  }
  return issues;
}

/** Text-safe variant of the tech colour (used for any tech-blue text on white). */
export function techTextColor(tech: string): string {
  return contrastRatio(tech, WHITE) >= 4.5 ? tech.toUpperCase() : darkenToContrast(tech, WHITE, 4.5);
}

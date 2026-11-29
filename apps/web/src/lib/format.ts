/** "036 230 28 98" → "tel:+31362302898" (Dutch numbers; already-international numbers kept). */
export function telHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return `tel:${digits}`;
  if (digits.startsWith("00")) return `tel:+${digits.slice(2)}`;
  if (digits.startsWith("0")) return `tel:+31${digits.slice(1)}`;
  return `tel:${digits}`;
}

/** Translation lookup with a visible key fallback (missing keys are reported in Admin → Localization). */
export const tr = (strings: Record<string, string>) => (key: string) => strings[key] ?? key;

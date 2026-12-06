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

/** Initials for an avatar from a full name: first letter of the first and last word ("Jan de Vries" → "JV"). */
export function nameInitials(name: string) {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return `${w[0]?.[0] ?? ""}${w.length > 1 ? w[w.length - 1]![0] : ""}`.toUpperCase();
}

// Locale constants and localized static route segments (docs/05 §4).
// Languages themselves are DB records; these are the seeded defaults and the
// segment keys the web app routes on.

export const SEED_LANGUAGES = [
  { code: "nl", locale: "nl-NL", name: "Nederlands", isDefault: true, sortOrder: 0 },
  { code: "en", locale: "en", name: "English", isDefault: false, sortOrder: 1 },
] as const;

export const ROUTE_SEGMENTS = {
  products: { nl: "producten", en: "products" },
  manuals: { nl: "handleidingen", en: "manuals" },
  blog: { nl: "kennisbank", en: "knowledge" },
  portal: { nl: "klantenportaal", en: "customer-portal" },
  search: { nl: "zoeken", en: "search" },
} as const;

export type RouteKey = keyof typeof ROUTE_SEGMENTS;

/** Normalizes a slug: lower-case, ASCII, hyphen-separated, no leading/trailing hyphen. */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9/]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/(^-|-$)/g, "")
    .replace(/\/-|-\//g, "/");
}

/** Valid page slug: segments of [a-z0-9-] separated by "/", or "" for the locale home. */
export const SLUG_PATTERN = /^$|^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;

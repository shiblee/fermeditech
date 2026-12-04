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

/**
 * Makes one address segment from a title: lower-case ASCII words joined by hyphens. A "/" in the title
 * ("8 L / 10 L") becomes a hyphen too: generated slugs are never nested. Nested page addresses are typed
 * by hand and checked with SLUG_PATTERN.
 */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Valid page slug: segments of [a-z0-9-] separated by "/", or "" for the locale home. */
export const SLUG_PATTERN = /^$|^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;

/** Valid single-segment slug (products, categories, articles): no "/". */
export const FLAT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

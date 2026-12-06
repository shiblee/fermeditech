import { slugify } from "@fermeditech/shared";

/**
 * A web address (slug) made from a name or title, with -2, -3… added when it is already taken.
 * Slugs are managed here, not in the admin panel: they are made once and then kept, so live addresses never change.
 */
export async function freeSlug(text: string, isTaken: (slug: string) => Promise<boolean>) {
  const root = slugify(text) || "item";
  let slug = root;
  for (let n = 2; await isTaken(slug); n++) slug = `${root}-${n}`;
  return slug;
}

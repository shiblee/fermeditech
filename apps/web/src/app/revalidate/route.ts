// Called by the API after admin changes so the public site shows them on the next request.
// Protected by a shared secret; never exposed to browsers (the API calls it server-to-server).
import { revalidateTag } from "next/cache";
import { timingSafeEqual } from "node:crypto";

const TAGS = ["site", "pages", "catalogue"] as const;

export async function POST(request: Request) {
  const secret = process.env.REVALIDATE_SECRET ?? "";
  const given = request.headers.get("x-revalidate-secret") ?? "";
  const ok = secret.length >= 32 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return new Response(null, { status: 403 });
  for (const tag of TAGS) revalidateTag(tag, { expire: 0 });
  return new Response(null, { status: 204 });
}

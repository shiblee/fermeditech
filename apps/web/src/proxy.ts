import { NextResponse, type NextRequest } from "next/server";

const LANG_COOKIE = "ft_lang";
const API = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";

// Redirect table (spec §27, §38), cached in memory for 30 seconds.
let redirectMap: Record<string, [string, number]> = {};
let redirectsLoadedAt = 0;
let loading: Promise<void> | null = null;
async function redirects() {
  if (Date.now() - redirectsLoadedAt > 30_000 && !loading) {
    loading = fetch(`${API}/api/public/redirects/map`, { signal: AbortSignal.timeout(1500) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) redirectMap = d.redirects; redirectsLoadedAt = Date.now(); })
      .catch(() => { redirectsLoadedAt = Date.now() - 20_000; }) // retry soon; never block the site
      .finally(() => { loading = null; });
  }
  if (!redirectsLoadedAt && loading) await loading; // first request after start-up
  return redirectMap;
}
const normalize = (p: string) => { let x = p.length > 1 ? p.replace(/\/+$/, "") : p; try { x = decodeURI(x); } catch { /* keep */ } return x; };

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname !== "/" && !pathname.startsWith("/admin") && !pathname.startsWith("/portal") && !pathname.startsWith("/manufacturer")) {
    const hit = (await redirects())[normalize(pathname)];
    if (hit) {
      void fetch(`${API}/api/public/redirects/hit`, { method: "POST", headers: { "content-type": "application/json", origin: request.nextUrl.origin }, body: JSON.stringify({ path: normalize(pathname) }) }).catch(() => {});
      const target = hit[0].startsWith("https://") ? hit[0] : new URL(hit[0] + request.nextUrl.search, request.url);
      return NextResponse.redirect(target, hit[1]);
    }
  }

  // "/" → visitor's saved language, else browser language, else Dutch (default).
  if (pathname === "/") {
    const saved = request.cookies.get(LANG_COOKIE)?.value;
    const accept = request.headers.get("accept-language") ?? "";
    const browser = /^\s*en\b/i.test(accept) ? "en" : "nl";
    const target = saved === "nl" || saved === "en" ? saved : browser;
    return NextResponse.redirect(new URL(`/${target}`, request.url), 302);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  // With S3 storage, public images come from the CDN (the API's S3_PUBLIC_URL); its origin goes in MEDIA_ORIGIN.
  const mediaOrigin = mediaOriginFromEnv();
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data:${mediaOrigin ? ` ${mediaOrigin}` : ""}`,
    "font-src 'self'",
    "connect-src 'self'",
    // Map embed (loaded only after the visitor clicks "Load map").
    "frame-src https://www.openstreetmap.org",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("x-pathname", pathname);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);

  // Remember the language the visitor is browsing in.
  const first = pathname.split("/")[1];
  if ((first === "nl" || first === "en") && request.cookies.get(LANG_COOKIE)?.value !== first) {
    response.cookies.set(LANG_COOKIE, first, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  return response;
}

export const config = {
  matcher: [{ source: "/((?!api|media|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)" }],
};

function mediaOriginFromEnv(): string {
  const raw = process.env.MEDIA_ORIGIN;
  if (!raw) return "";
  try {
    return new URL(raw).origin;
  } catch {
    return "";
  }
}

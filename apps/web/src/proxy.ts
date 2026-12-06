import { NextResponse, type NextRequest } from "next/server";

const LANG_COOKIE = "ft_lang";

/** Saved language (ft_lang cookie), else the browser language, else Dutch. */
function preferredLang(request: NextRequest): "nl" | "en" {
  const saved = request.cookies.get(LANG_COOKIE)?.value;
  if (saved === "nl" || saved === "en") return saved;
  return /^\s*en\b/i.test(request.headers.get("accept-language") ?? "") ? "en" : "nl";
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // "/" → visitor's saved language, else browser language, else Dutch (default).
  if (pathname === "/") {
    return NextResponse.redirect(new URL(`/${preferredLang(request)}`, request.url), 302);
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

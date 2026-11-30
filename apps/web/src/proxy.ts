import { NextResponse, type NextRequest } from "next/server";

const LANG_COOKIE = "ft_lang";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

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
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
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

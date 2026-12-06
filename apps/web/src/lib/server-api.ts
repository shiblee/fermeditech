// Server-side data access for the public website (server components only).
import "server-only";
import { cookies } from "next/headers";
import type { SiteData, PublicPage, Alternate } from "./types";

const API = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";
const REVALIDATE = Number(process.env.PUBLIC_REVALIDATE_SECONDS ?? 15);

export async function getSite(locale: string): Promise<SiteData | null> {
  const res = await fetch(`${API}/api/public/site?locale=${encodeURIComponent(locale)}`, { next: { revalidate: REVALIDATE, tags: ["site"] } });
  if (res.status === 400) return null;
  if (!res.ok) throw new Error(`Site data unavailable (${res.status})`);
  return res.json();
}

export async function getPage(locale: string, slug: string): Promise<{ page: PublicPage | null; availableIn: (Alternate & { title: string })[] }> {
  const url = `${API}/api/public/page?locale=${encodeURIComponent(locale)}&slug=${encodeURIComponent(slug)}`;
  const res = await fetch(url, { next: { revalidate: REVALIDATE, tags: ["pages"] } });
  if (res.status === 404) return { page: null, availableIn: (await res.json()).availableIn ?? [] };
  if (res.status === 400) return { page: null, availableIn: [] }; // unknown or disabled language
  if (!res.ok) throw new Error(`Page unavailable (${res.status})`);
  return { page: (await res.json()).page, availableIn: [] };
}

export async function getSitemapEntries(): Promise<{ path: string; lastModified: string; alternates: Alternate[] }[]> {
  const res = await fetch(`${API}/api/public/sitemap`, { next: { revalidate: 300 } });
  if (!res.ok) return [];
  return (await res.json()).entries;
}

/** True when the visitor is a signed-in admin (used to preview the site while Coming Soon mode is on). */
export async function isAdminPreview(): Promise<boolean> {
  const jar = await cookies();
  const sid = jar.get("ft_sid")?.value;
  if (!sid) return false;
  const res = await fetch(`${API}/api/auth/me`, { headers: { cookie: `ft_sid=${sid}` }, cache: "no-store" });
  if (!res.ok) return false;
  const me = await res.json();
  return me.user?.type === "ADMIN" && (!me.mfa.required || me.mfa.passed);
}

export const siteUrl = () => (process.env.SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");

export interface Partner { id: string; name: string; logo: { url: string; small: string; width: number | null; height: number | null } }

export async function getPartners(locale: string): Promise<Partner[]> {
  const res = await fetch(`${API}/api/public/partner-logos?locale=${encodeURIComponent(locale)}`, { next: { revalidate: REVALIDATE, tags: ["site"] } });
  if (!res.ok) return [];
  return (await res.json()).items;
}

export interface Certificate { id: string; title: string; expiresAt: string | null; file: { url: string; sizeBytes: number } | null }

/** Certificates managed in Admin → Certificates (published, public, not expired). */
export async function getCertificates(locale: string): Promise<Certificate[]> {
  const res = await fetch(`${API}/api/public/catalogue/certificates?locale=${encodeURIComponent(locale)}`, { next: { revalidate: REVALIDATE, tags: ["site"] } });
  if (!res.ok) return [];
  return (await res.json()).items;
}

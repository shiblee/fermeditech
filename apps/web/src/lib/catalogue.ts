import "server-only";
import type { Alternate } from "./types";

const API = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";
const REVALIDATE = Number(process.env.PUBLIC_REVALIDATE_SECONDS ?? 15);

export interface ImageSet { url: string; srcSet: string; avifSrcSet?: string; small: string; large: string; width: number | null; height: number | null; alt: string }
export interface ProductCardData {
  id: string; name: string; slug: string; path: string; shortDescription: string | null; manufacturer: string; modelNumber: string | null;
  availability: string; saleEnabled: boolean; rentalEnabled: boolean; isFeatured: boolean; category: { name: string; slug: string } | null; image: ImageSet | null;
}
export interface CategoryData { id: string; name: string; slug: string; seo: { title?: string; description?: string } | null; productCount: number; path: string; alternates: Alternate[] }
export interface Listing {
  items: ProductCardData[]; total: number; page: number; pageSize: number; pageCount: number;
  facets: { manufacturers: { name: string; slug: string; count: number }[]; availability: { value: string; count: number }[]; specs: { key: string; dataType: string; unit: string | null; label: string; min?: number; max?: number; count?: number }[] };
  category: { id: string; name: string; slug: string; seo: { title?: string; description?: string } | null } | null;
}
export interface ProductDetail {
  id: string; name: string; slug: string; shortDescription: string | null; fullDescription: string | null; keyFeatures: string[];
  intendedUse: string | null; safetyInfo: string | null; warrantyInfo: string | null; seo: { title?: string; description?: string; robots?: string } | null; updatedAt: string;
  manufacturer: { name: string }; modelNumber: string | null; sku: string | null; availability: string;
  saleEnabled: boolean; rentalEnabled: boolean; maintenanceEnabled: boolean;
  category: { name: string; slug: string; path: string } | null; images: ImageSet[];
  documents: { id: string; type: string; title: string; language: string | null; file: { url: string; sizeBytes: number; mimeType: string } | null }[];
  specs: { group: string; label: string; unit: string | null; value: number | string | boolean | null }[];
  related: ProductCardData[]; alternates: Alternate[];
}

async function get<T>(path: string, tags: string[] = ["catalogue"]): Promise<{ status: number; data: T }> {
  const res = await fetch(`${API}/api/public/catalogue${path}`, { next: { revalidate: REVALIDATE, tags } });
  if (res.status >= 500) throw new Error(`Catalogue unavailable (${res.status})`);
  return { status: res.status, data: (await res.json()) as T };
}

export const listingSegment = (locale: string) => (locale === "nl" ? "producten" : "products");

export async function getCategories(locale: string) {
  const r = await get<{ items: CategoryData[] }>(`/categories?locale=${locale}`);
  return r.status === 200 ? r.data.items : [];
}

export async function getListing(locale: string, params: Record<string, string | undefined>) {
  const qs = new URLSearchParams({ locale });
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
  const r = await get<Listing>(`/products?${qs}`);
  return r.status === 200 ? r.data : null;
}

export async function getProduct(locale: string, slug: string) {
  const r = await get<{ product?: ProductDetail; availableIn?: (Alternate & { title: string })[] }>(`/products/${encodeURIComponent(slug)}?locale=${locale}`);
  return { product: r.status === 200 ? r.data.product! : null, availableIn: r.data.availableIn ?? [] };
}

export async function getCompare(locale: string, ids: string[]) {
  if (!ids.length) return { items: [], attributes: [] };
  const r = await get<{ items: (ProductCardData & { specs: Record<string, unknown> })[]; attributes: { key: string; label: string; unit: string | null }[] }>(`/compare?locale=${locale}&ids=${ids.join(",")}`);
  return r.status === 200 ? r.data : { items: [], attributes: [] };
}

export async function getFeatured(locale: string, ids: string[], limit: number) {
  const r = await get<{ items: ProductCardData[] }>(`/featured?locale=${locale}&limit=${limit}${ids.length ? `&ids=${ids.join(",")}` : ""}`);
  return r.status === 200 ? r.data.items : [];
}

export async function getManuals(locale: string) {
  const r = await get<{ items: { id: string; product: string; productPath: string; manufacturer: string; title: string; language: string | null; file: { url: string; sizeBytes: number } | null }[] }>(`/manuals?locale=${locale}`);
  return r.status === 200 ? r.data.items : [];
}

export async function getSupported(locale: string) {
  const r = await get<{ items: { id: string; name: string; manufacturer: string; category: string; path: string | null }[] }>(`/supported?locale=${locale}`);
  return r.status === 200 ? r.data.items : [];
}

/** A specification value in the visitor's language: numbers and the decimals inside text values ("20.7 × 8.3") use the locale's separator. */
export function fmtSpec(v: string | number, locale: string) {
  if (typeof v === "number") return v.toLocaleString(locale);
  const sep = (1.5).toLocaleString(locale).charAt(1);
  return sep === "." ? v : v.replace(/(\d)\.(\d)/g, `$1${sep}$2`);
}
export const fmtSize = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

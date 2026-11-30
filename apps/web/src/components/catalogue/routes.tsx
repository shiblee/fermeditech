// Route implementations shared by the Dutch and English URL folders
// (/nl/producten ↔ /en/products, /nl/handleidingen ↔ /en/manuals).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSite, siteUrl } from "@/lib/server-api";
import { fmtSize, getCategories, getCompare, getManuals, getProduct, listingSegment } from "@/lib/catalogue";
import { tr } from "@/lib/format";
import { SiteFrame } from "../site/SiteFrame";
import { Icon } from "../Icon";
import { CatalogueListing, type SearchParams } from "./CatalogueListing";
import { ProductPage } from "./ProductPage";
import { AvailabilityBadge } from "./ProductCard";
import { CompareRemove } from "./CompareToggle";

type LP = Promise<{ locale: string }>;
type SP = Promise<SearchParams>;

const SEGMENTS = { products: { nl: "producten", en: "products" }, manuals: { nl: "handleidingen", en: "manuals" }, compare: { nl: "vergelijken", en: "compare" } } as const;

async function siteFor(locale: string, kind: keyof typeof SEGMENTS, segment: string) {
  if ((SEGMENTS[kind] as Record<string, string>)[locale] !== segment) notFound();
  const site = await getSite(locale);
  if (!site) notFound();
  return site;
}

const languagesMeta = (site: Awaited<ReturnType<typeof getSite>>, paths: { locale: string; path: string }[]) => {
  const out: Record<string, string> = {};
  for (const a of paths) {
    const l = site!.languages.find((x) => x.code === a.locale);
    if (l) out[l.locale] = `${siteUrl()}${a.path}`;
  }
  const def = paths.find((a) => a.locale === site!.defaultLocale);
  if (def) out["x-default"] = `${siteUrl()}${def.path}`;
  return out;
};

// ───── Listing ─────
export function listingRoute(segment: string) {
  async function generateMetadata({ params }: { params: LP }): Promise<Metadata> {
    const { locale } = await params;
    const site = await siteFor(locale, "products", segment);
    const t = tr(site.strings);
    const paths = site.languages.map((l) => ({ locale: l.code, path: `/${l.code}/${listingSegment(l.code)}` }));
    return { title: `${t("catalogue.title")} | ${site.settings.company.name}`, description: t("catalogue.intro"), alternates: { canonical: `/${locale}/${segment}`, languages: languagesMeta(site, paths) } };
  }
  async function Page({ params, searchParams }: { params: LP; searchParams: SP }) {
    const { locale } = await params;
    const site = await siteFor(locale, "products", segment);
    return CatalogueListing({ site, locale, searchParams: await searchParams });
  }
  return { generateMetadata, Page };
}

// ───── Category ─────
export function categoryRoute(segment: string) {
  type P = Promise<{ locale: string; category: string }>;
  async function generateMetadata({ params }: { params: P }): Promise<Metadata> {
    const { locale, category } = await params;
    const site = await siteFor(locale, "products", segment);
    const c = (await getCategories(locale)).find((x) => x.slug === category);
    if (!c) return {};
    return {
      title: c.seo?.title || `${c.name} | ${site.settings.company.name}`,
      description: c.seo?.description || c.description || undefined,
      alternates: { canonical: c.path, languages: languagesMeta(site, c.alternates) },
    };
  }
  async function Page({ params, searchParams }: { params: P; searchParams: SP }) {
    const { locale, category } = await params;
    const site = await siteFor(locale, "products", segment);
    const c = (await getCategories(locale)).find((x) => x.slug === decodeURIComponent(category));
    if (!c) notFound();
    return CatalogueListing({ site, locale, categorySlug: c.slug, searchParams: await searchParams });
  }
  return { generateMetadata, Page };
}

// ───── Product detail ─────
export function productRoute(segment: string) {
  type P = Promise<{ locale: string; slug: string }>;
  async function generateMetadata({ params }: { params: P }): Promise<Metadata> {
    const { locale, slug } = await params;
    const site = await siteFor(locale, "products", segment);
    const { product: p } = await getProduct(locale, decodeURIComponent(slug));
    if (!p) return {};
    const robots = p.seo?.robots ?? "index,follow";
    return {
      title: p.seo?.title || `${p.name} | ${p.manufacturer.name} | ${site.settings.company.name}`,
      description: p.seo?.description || p.shortDescription || undefined,
      alternates: { canonical: `/${locale}/${segment}/${p.slug}`, languages: languagesMeta(site, p.alternates) },
      robots: { index: !robots.startsWith("noindex"), follow: !robots.endsWith("nofollow") },
      openGraph: { title: p.name, description: p.shortDescription ?? undefined, images: p.images[0] ? [p.images[0].large] : undefined, type: "website" },
    };
  }
  async function Page({ params }: { params: P }) {
    const { locale, slug } = await params;
    const site = await siteFor(locale, "products", segment);
    const { product } = await getProduct(locale, decodeURIComponent(slug));
    if (!product) notFound();
    return ProductPage({ site, locale, product });
  }
  return { generateMetadata, Page };
}

// ───── Compare ─────
export function compareRoute(productSegment: string, compareSegment: string) {
  async function generateMetadata({ params }: { params: LP }): Promise<Metadata> {
    const { locale } = await params;
    const site = await siteFor(locale, "products", productSegment);
    return { title: `${tr(site.strings)("catalogue.compareTitle")} | ${site.settings.company.name}`, robots: { index: false, follow: true } };
  }
  async function Page({ params, searchParams }: { params: LP; searchParams: SP }) {
    const { locale } = await params;
    const site = await siteFor(locale, "products", productSegment);
    if (SEGMENTS.compare[locale as "nl" | "en"] !== compareSegment) notFound();
    const t = tr(site.strings);
    const raw = (await searchParams).ids;
    const ids = String(Array.isArray(raw) ? raw[0] : raw ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 4);
    const { items, attributes } = await getCompare(locale, ids);
    const base = `/${locale}/${productSegment}`;
    const compareBase = `${base}/${compareSegment}`;
    const alternates = site.languages.map((l) => ({ locale: l.code, path: `/${l.code}/${listingSegment(l.code)}/${SEGMENTS.compare[l.code as "nl" | "en"]}` }));
    return (
      <SiteFrame site={site} alternates={alternates}>
        <div className="page-hero">
          <div className="container-wide">
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <ol>
                <li><a href={site.systemPaths.home ?? `/${locale}`}>{t("common.home")}</a></li>
                <li><a href={base}>{t("catalogue.title")}</a></li>
                <li aria-current="page">{t("catalogue.compareTitle")}</li>
              </ol>
            </nav>
            <h1>{t("catalogue.compareTitle")}</h1>
          </div>
        </div>
        <div className="container-wide section-tight">
          {items.length < 2 ? (
            <div className="empty-state">
              <Icon name="clipboard" />
              <p>{t("catalogue.compareEmpty")}</p>
              <a className="btn btn-primary" href={base}>{t("catalogue.allProducts")}</a>
            </div>
          ) : (
            <div className="compare-wrap">
              <table className="compare-table">
                <caption className="visually-hidden">{t("catalogue.compareTitle")}</caption>
                <thead>
                  <tr>
                    <td />
                    {items.map((p) => (
                      <th key={p.id} scope="col">
                        {p.image ? <img src={p.image.small} alt="" width={160} height={120} loading="lazy" /> : null}
                        <a href={p.path}>{p.name}</a>
                        <CompareRemove id={p.id} label={t("catalogue.remove")} compareBase={compareBase} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr><th scope="row">{t("product.manufacturer")}</th>{items.map((p) => <td key={p.id}>{p.manufacturer}</td>)}</tr>
                  <tr><th scope="row">{t("product.category")}</th>{items.map((p) => <td key={p.id}>{p.category?.name ?? "—"}</td>)}</tr>
                  <tr><th scope="row">{t("catalogue.availability")}</th>{items.map((p) => <td key={p.id}><AvailabilityBadge value={p.availability} t={t} /></td>)}</tr>
                  <tr><th scope="row">{t("product.forPurchase")}</th>{items.map((p) => <td key={p.id}>{p.saleEnabled ? "✓" : "—"}</td>)}</tr>
                  <tr><th scope="row">{t("product.forRental")}</th>{items.map((p) => <td key={p.id}>{p.rentalEnabled ? "✓" : "—"}</td>)}</tr>
                  {attributes.map((a) => (
                    <tr key={a.key}>
                      <th scope="row">{a.label}{a.unit ? ` (${a.unit})` : ""}</th>
                      {items.map((p) => {
                        const v = p.specs[a.key];
                        return <td key={p.id}>{v === undefined || v === null ? "—" : typeof v === "boolean" ? (v ? "✓" : "—") : String(v)}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {attributes.length ? <p className="small-note">{t("product.specsNote")}</p> : null}
            </div>
          )}
        </div>
      </SiteFrame>
    );
  }
  return { generateMetadata, Page };
}

// ───── Manuals ─────
export function manualsRoute(segment: string) {
  async function generateMetadata({ params }: { params: LP }): Promise<Metadata> {
    const { locale } = await params;
    const site = await siteFor(locale, "manuals", segment);
    const t = tr(site.strings);
    const paths = site.languages.map((l) => ({ locale: l.code, path: `/${l.code}/${SEGMENTS.manuals[l.code as "nl" | "en"]}` }));
    return { title: `${t("manuals.title")} | ${site.settings.company.name}`, description: t("manuals.intro"), alternates: { canonical: `/${locale}/${segment}`, languages: languagesMeta(site, paths) } };
  }
  async function Page({ params }: { params: LP }) {
    const { locale } = await params;
    const site = await siteFor(locale, "manuals", segment);
    const t = tr(site.strings);
    const manuals = await getManuals(locale);
    if (!manuals.length) notFound();
    const alternates = site.languages.map((l) => ({ locale: l.code, path: `/${l.code}/${SEGMENTS.manuals[l.code as "nl" | "en"]}` }));
    return (
      <SiteFrame site={site} alternates={alternates}>
        <div className="page-hero">
          <div className="container">
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <ol><li><a href={site.systemPaths.home ?? `/${locale}`}>{t("common.home")}</a></li><li aria-current="page">{t("manuals.title")}</li></ol>
            </nav>
            <h1>{t("manuals.title")}</h1>
            <p className="lead">{t("manuals.intro")}</p>
          </div>
        </div>
        <div className="container section-tight">
          <ul className="manual-list">
            {manuals.map((m) => m.file ? (
              <li key={m.id}>
                <div>
                  <p className="product-maker">{m.manufacturer}</p>
                  <h2><a href={m.productPath}>{m.product}</a></h2>
                  <p className="doc-meta">{m.title} · PDF · {fmtSize(m.file.sizeBytes)}{m.language ? ` · ${t(`language.${m.language}`)}` : ""}</p>
                </div>
                <a className="btn btn-secondary btn-sm" href={m.file.url} download>
                  <Icon name="book" />{t("product.download")}<span className="visually-hidden">: {m.title}</span>
                </a>
              </li>
            ) : null)}
          </ul>
        </div>
      </SiteFrame>
    );
  }
  return { generateMetadata, Page };
}

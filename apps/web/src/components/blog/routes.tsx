// Knowledge centre (spec §22): /nl/kennisbank ↔ /en/knowledge, server-rendered with hreflang and Article JSON-LD.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getSite, siteUrl } from "@/lib/server-api";
import { tr } from "@/lib/format";
import { SiteFrame } from "../site/SiteFrame";
import { Icon } from "../Icon";
import { Picture } from "@/components/Picture";

const API = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";
const SEGMENT = { nl: "kennisbank", en: "knowledge" } as const;
const CATEGORIES = ["NEWS", "KNOWLEDGE", "PRODUCTS", "REGULATION", "TRAVEL", "TIPS"] as const;
type LP = Promise<{ locale: string }>;
type SP = Promise<{ category?: string; page?: string; q?: string }>;

interface Item { slug: string; path: string; title: string; excerpt: string | null; category: string; isFeatured: boolean; publishedAt: string; readingMinutes: number; image: { url: string; srcSet?: string; avifSrcSet?: string; alt?: string; width?: number | null; height?: number | null } | null }
interface Article { title: string; slug: string; excerpt: string | null; body: string; sources: { title: string; url: string }[]; seo: { title?: string; description?: string; robots?: string }; category: string; tags: string[]; publishedAt: string; updatedAt: string; readingMinutes: number; author: string | null; medicalReview: { by: string | null; at: string } | null; image: Item["image"]; alternates: { locale: string; path: string }[]; related: { title: string; path: string; excerpt: string | null }[] }

async function siteFor(locale: string, segment: string) {
  if (SEGMENT[locale as "nl" | "en"] !== segment) notFound();
  const site = await getSite(locale);
  if (!site || !site.settings.features?.blog) notFound();
  return site;
}
const fmt = (d: string, locale: string) => new Date(d).toLocaleDateString(locale === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });

export function blogListRoute(segment: string) {
  async function generateMetadata({ params }: { params: LP }): Promise<Metadata> {
    const { locale } = await params;
    const site = await siteFor(locale, segment);
    const t = tr(site.strings);
    return { title: `${t("blog.title")} | ${site.settings.company.name}`, description: t("blog.intro"), alternates: { canonical: `/${locale}/${segment}`, languages: Object.fromEntries(site.languages.map((l) => [l.locale, `${siteUrl()}/${l.code}/${SEGMENT[l.code as "nl" | "en"]}`])) } };
  }
  async function Page({ params, searchParams }: { params: LP; searchParams: SP }) {
    const { locale } = await params;
    const sp = await searchParams;
    const site = await siteFor(locale, segment);
    const t = tr(site.strings);
    const category = CATEGORIES.includes(sp.category as never) ? sp.category : undefined;
    const page = Math.max(1, Number(sp.page) || 1);
    const qs = new URLSearchParams({ locale, page: String(page), ...(category ? { category } : {}), ...(sp.q ? { q: sp.q.slice(0, 100) } : {}) });
    const data: { items: Item[]; pageCount: number; total: number } = await fetch(`${API}/api/public/blog?${qs}`, { next: { revalidate: 30, tags: ["pages"] } }).then((r) => r.json());
    const base = `/${locale}/${segment}`;
    const link = (p: Record<string, string | undefined>) => { const q = new URLSearchParams(Object.entries({ category, q: sp.q, ...p }).filter(([, v]) => v) as [string, string][]); return `${base}${q.size ? `?${q}` : ""}`; };
    const alternates = site.languages.map((l) => ({ locale: l.code, path: `/${l.code}/${SEGMENT[l.code as "nl" | "en"]}` }));
    return (
      <SiteFrame site={site} alternates={alternates}>
        <section className="page-hero"><div className="container"><h1>{t("blog.title")}</h1><p className="lead">{t("blog.intro")}</p></div></section>
        <section className="section-tight"><div className="container">
          <nav className="chip-nav" aria-label={t("blog.categories")}>
            <a href={link({ category: undefined, page: undefined })} aria-current={!category ? "page" : undefined} className="chip">{t("blog.all")}</a>
            {CATEGORIES.map((c) => <a key={c} href={link({ category: c, page: undefined })} aria-current={category === c ? "page" : undefined} className="chip">{t(`blog.cat.${c}`)}</a>)}
          </nav>
          <form className="blog-search" action={base} role="search">
            {category ? <input type="hidden" name="category" value={category} /> : null}
            <label htmlFor="bq" className="visually-hidden">{t("blog.search")}</label>
            <input id="bq" type="search" name="q" defaultValue={sp.q ?? ""} placeholder={t("blog.search")} />
            <button className="btn btn-secondary" type="submit"><Icon name="search" /><span className="visually-hidden">{t("blog.search")}</span></button>
          </form>
          {data.items.length === 0 ? <p className="lead">{t("blog.empty")}</p> : (
            <ul className="blog-grid">
              {data.items.map((a, i) => (
                <li key={a.slug} className={`blog-card${a.isFeatured && page === 1 && i === 0 ? " is-featured" : ""}`}>
                  {a.image ? <Picture avifSrcSet={a.image.avifSrcSet} src={a.image.url} srcSet={a.image.srcSet || undefined} sizes="(max-width: 700px) 100vw, 33vw" alt="" loading={i > 2 ? "lazy" : undefined} width={a.image.width ?? undefined} height={a.image.height ?? undefined} /> : <div className="blog-card-placeholder" aria-hidden="true"><Icon name="book" /></div>}
                  <div className="blog-card-body">
                    <p className="blog-meta">{t(`blog.cat.${a.category}`)} · {fmt(a.publishedAt, locale)} · {t("blog.minutes").replace("{n}", String(a.readingMinutes))}</p>
                    <h2><a href={a.path}>{a.title}</a></h2>
                    {a.excerpt ? <p>{a.excerpt}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {data.pageCount > 1 ? (
            <nav className="pager" aria-label={t("blog.pages")}>
              {page > 1 ? <a className="btn btn-secondary" href={link({ page: String(page - 1) })} rel="prev">← {t("blog.newer")}</a> : <span />}
              {page < data.pageCount ? <a className="btn btn-secondary" href={link({ page: String(page + 1) })} rel="next">{t("blog.older")} →</a> : null}
            </nav>
          ) : null}
        </div></section>
      </SiteFrame>
    );
  }
  return { generateMetadata, Page };
}

export function blogArticleRoute(segment: string) {
  type P = Promise<{ locale: string; slug: string }>;
  async function load(locale: string, slug: string): Promise<Article | null> {
    const r = await fetch(`${API}/api/public/blog/${encodeURIComponent(slug)}?locale=${locale}`, { next: { revalidate: 30, tags: ["pages"] } });
    return r.ok ? r.json() : null;
  }
  async function generateMetadata({ params }: { params: P }): Promise<Metadata> {
    const { locale, slug } = await params;
    const site = await siteFor(locale, segment);
    const a = await load(locale, slug);
    if (!a) return {};
    return {
      title: `${a.seo.title || a.title} | ${site.settings.company.name}`, description: a.seo.description || a.excerpt || undefined,
      ...(a.seo.robots?.startsWith("noindex") ? { robots: { index: false } } : {}),
      alternates: { canonical: `/${locale}/${segment}/${slug}`, languages: Object.fromEntries(a.alternates.map((x) => [site.languages.find((l) => l.code === x.locale)?.locale ?? x.locale, `${siteUrl()}${x.path}`])) },
      openGraph: { type: "article", title: a.title, description: a.excerpt ?? undefined, publishedTime: a.publishedAt, modifiedTime: a.updatedAt, ...(a.image ? { images: [`${siteUrl()}${a.image.url}`] } : {}) },
    };
  }
  async function Page({ params }: { params: P }) {
    const { locale, slug } = await params;
    const site = await siteFor(locale, segment);
    const a = await load(locale, slug);
    if (!a) notFound();
    const t = tr(site.strings);
    const nonce = (await headers()).get("x-nonce") ?? undefined;
    const jsonLd = {
      "@context": "https://schema.org", "@type": a.medicalReview ? "MedicalWebPage" : "Article",
      headline: a.title, description: a.excerpt ?? undefined, datePublished: a.publishedAt, dateModified: a.updatedAt, inLanguage: locale,
      ...(a.image ? { image: `${siteUrl()}${a.image.url}` } : {}),
      ...(a.author ? { author: { "@type": "Person", name: a.author } } : {}),
      ...(a.medicalReview ? { lastReviewed: a.medicalReview.at, ...(a.medicalReview.by ? { reviewedBy: { "@type": "Person", name: a.medicalReview.by } } : {}) } : {}),
      publisher: { "@type": "Organization", name: site.settings.company.name },
    };
    return (
      <SiteFrame site={site} alternates={a.alternates}>
        {/* nosemgrep: react-dangerouslysetinnerhtml -- JSON-LD from our own data, "<" escaped */}
        <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
        <article className="article">
          <header className="container article-head">
            <nav className="breadcrumbs" aria-label={t("blog.breadcrumb")}><a href={`/${locale}`}>{t("common.home")}</a> › <a href={`/${locale}/${segment}`}>{t("blog.title")}</a></nav>
            <p className="blog-meta">{t(`blog.cat.${a.category}`)} · {fmt(a.publishedAt, locale)} · {t("blog.minutes").replace("{n}", String(a.readingMinutes))}</p>
            <h1>{a.title}</h1>
            {a.excerpt ? <p className="lead">{a.excerpt}</p> : null}
            {a.medicalReview ? <p className="review-badge"><Icon name="shield" />{t("blog.reviewed").replace("{name}", a.medicalReview.by ?? "").replace("{date}", fmt(a.medicalReview.at, locale))}</p> : null}
          </header>
          {a.image ? <div className="container article-image"><Picture avifSrcSet={a.image.avifSrcSet} src={a.image.url} srcSet={a.image.srcSet || undefined} sizes="(max-width: 900px) 100vw, 860px" alt={a.image.alt ?? ""} width={a.image.width ?? undefined} height={a.image.height ?? undefined} /></div> : null}
          <div className="container prose article-body" dangerouslySetInnerHTML={{ __html: a.body }} />
          <footer className="container article-foot">
            {a.sources.length ? (
              <section aria-labelledby="src"><h2 id="src">{t("blog.sources")}</h2>
                <ol>{a.sources.map((s, i) => <li key={i}>{s.url ? <a href={s.url} rel="noopener noreferrer" target="_blank">{s.title}</a> : s.title}</li>)}</ol>
              </section>
            ) : null}
            {a.medicalReview ? <p className="product-note"><Icon name="info" />{t("blog.disclaimer")}</p> : null}
            {a.related.length ? (
              <section aria-labelledby="rel"><h2 id="rel">{t("blog.related")}</h2>
                <ul className="related-list">{a.related.map((r) => <li key={r.path}><a href={r.path}>{r.title}</a>{r.excerpt ? <p>{r.excerpt}</p> : null}</li>)}</ul>
              </section>
            ) : null}
          </footer>
        </article>
      </SiteFrame>
    );
  }
  return { generateMetadata, Page };
}

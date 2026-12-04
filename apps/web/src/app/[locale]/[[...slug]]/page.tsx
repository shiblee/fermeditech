import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getPage, getSite, siteUrl } from "@/lib/server-api";
import { tr } from "@/lib/format";
import type { PublicPage, SiteData } from "@/lib/types";
import { SiteFrame } from "@/components/site/SiteFrame";
import { Sections } from "@/components/sections/Sections";

type Params = Promise<{ locale: string; slug?: string[] }>;

const slugOf = (slug?: string[]) => (slug ?? []).map(decodeURIComponent).join("/");

function alternatesMeta(page: PublicPage, site: SiteData) {
  const base = siteUrl();
  const languages: Record<string, string> = {};
  for (const a of page.alternates) {
    const lang = site.languages.find((l) => l.code === a.locale);
    if (lang) languages[lang.locale] = `${base}${a.path}`;
  }
  const def = page.alternates.find((a) => a.locale === site.defaultLocale);
  if (def) languages["x-default"] = `${base}${def.path}`;
  return languages;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const [site, { page }] = await Promise.all([getSite(locale), getPage(locale, slugOf(slug))]);
  if (!site || !page) return {};
  const seo = page.seo ?? {};
  const path = page.slug ? `/${locale}/${page.slug}` : `/${locale}`;
  const robots = seo.robots ?? "index,follow";
  const title = seo.title || `${page.title} | ${site.settings.company.name}`;
  return {
    title,
    description: seo.description || page.summary || undefined,
    alternates: { canonical: seo.canonical || path, languages: alternatesMeta(page, site) },
    robots: { index: !robots.startsWith("noindex"), follow: !robots.endsWith("nofollow") },
    openGraph: {
      type: "website",
      title: seo.ogTitle || title,
      description: seo.ogDescription || seo.description || undefined,
      url: path,
      siteName: site.settings.company.name,
      locale: site.languages.find((l) => l.code === locale)?.locale.replace("-", "_"),
      ...(seo.ogImage ? { images: [seo.ogImage] } : {}),
    },
  };
}

export default async function CmsPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  const [site, { page }] = await Promise.all([getSite(locale), getPage(locale, slugOf(slug))]);
  if (!site || !page) notFound();
  const t = tr(site.strings);
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const isHome = page.systemKey === "home";
  const base = siteUrl();
  const homePath = site.systemPaths.home ?? `/${locale}`;

  const { company, address, contact } = site.settings;
  const jsonLd = isHome
    ? {
        "@context": "https://schema.org",
        "@type": "Organization",
        name: company.legalName || company.name,
        url: `${base}/${locale}`,
        email: contact.customerServiceEmail || undefined,
        telephone: contact.customerServicePhone || undefined,
        address: { "@type": "PostalAddress", streetAddress: address.street, postalCode: address.postalCode, addressLocality: address.city, addressCountry: address.country },
      }
    : {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: t("common.home"), item: `${base}${homePath}` },
          { "@type": "ListItem", position: 2, name: page.title, item: `${base}/${locale}/${page.slug}` },
        ],
      };

  // On the homepage the first hero's title is the page heading; otherwise a hidden heading names the page.
  const first = page.sections[0];
  const heroHeading = isHome && first?.type === "hero" && ((first.data.slides as { isVisible: boolean }[] | undefined) ?? []).some((sl) => sl.isVisible);

  return (
    <SiteFrame site={site} alternates={page.alternates} hasPartnersSection={page.sections.some((s) => s.type === "partners")}>
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      {!isHome ? (
        <div className="page-hero">
          <div className="container">
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <ol>
                <li><a href={homePath}>{t("common.home")}</a></li>
                <li aria-current="page">{page.title}</li>
              </ol>
            </nav>
            <h1>{page.title}</h1>
            {page.summary ? <p className="lead">{page.summary}</p> : null}
          </div>
        </div>
      ) : (
        heroHeading ? null : <h1 className="visually-hidden">{company.name}</h1>
      )}
      <Sections sections={page.sections} site={site} heroIsPageHeading={heroHeading} />
      {page.reviewedAt && (page.template === "medical" || page.template === "legal") ? (
        <div className="container review-note">
          {t("page.lastReviewed")} {new Date(page.reviewedAt).toLocaleDateString(site.languages.find((l) => l.code === locale)?.locale ?? locale)}
        </div>
      ) : null}
    </SiteFrame>
  );
}

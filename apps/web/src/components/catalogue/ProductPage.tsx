import { headers } from "next/headers";
import { fmtSize, listingSegment, type ProductDetail } from "@/lib/catalogue";
import type { SiteData } from "@/lib/types";
import { telHref, tr } from "@/lib/format";
import { siteUrl } from "@/lib/server-api";
import { SiteFrame } from "../site/SiteFrame";
import { Icon } from "../Icon";
import { AvailabilityBadge, ProductCard } from "./ProductCard";
import { Gallery } from "./Gallery";
import { fmt, infoMailto } from "./CatalogueListing";
import { RentalRequestForm } from "./RentalRequestForm";

export async function ProductPage({ site, locale, product: p }: { site: SiteData; locale: string; product: ProductDetail }) {
  const t = tr(site.strings);
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const base = `/${locale}/${listingSegment(locale)}`;
  const { contact } = site.settings;
  const mail = (subjectKey: string) => {
    const m = infoMailto(site, t(subjectKey));
    return m ? m.replace("{name}", encodeURIComponent(p.name)) : undefined;
  };
  // Request buttons open the site's own forms; e-mail links remain only as a fallback.
  const formLink = (type: string, subjectKey: string) => site.systemPaths.contact ? `${site.systemPaths.contact}?type=${type}&product=${p.id}&subject=${encodeURIComponent(t(subjectKey).replace("{name}", p.name))}#contactformulier` : mail(subjectKey);
  const serviceLink = site.systemPaths.service ? `${site.systemPaths.service}#service-aanvragen` : formLink("MAINTENANCE", "product.maintenanceSubject");
  const rentOnline = p.rentalEnabled && Boolean(site.settings.features?.rentalInquiries);
  const labels = Object.fromEntries(Object.entries(site.strings).filter(([k]) => k.startsWith("form.") || k.startsWith("svc.") || k.startsWith("rent.")));
  const langName = (code: string | null) => (code ? t(`language.${code}`) : null);
  const specGroups = [...new Set(p.specs.map((s) => s.group))];
  const fmtValue = (v: unknown, unit: string | null) =>
    typeof v === "boolean" ? (v ? "✓" : "—") : `${typeof v === "number" ? v.toLocaleString(locale) : v}${unit && unit !== "%" ? ` ${unit}` : unit ?? ""}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        name: p.name,
        brand: { "@type": "Brand", name: p.manufacturer.name },
        ...(p.modelNumber ? { model: p.modelNumber } : {}),
        ...(p.sku ? { sku: p.sku } : {}),
        ...(p.shortDescription ? { description: p.shortDescription } : {}),
        ...(p.images[0] ? { image: p.images.map((i) => `${siteUrl()}${i.url}`) } : {}),
        category: p.category?.name,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: t("common.home"), item: `${siteUrl()}/${locale}` },
          { "@type": "ListItem", position: 2, name: t("catalogue.title"), item: `${siteUrl()}${base}` },
          ...(p.category ? [{ "@type": "ListItem", position: 3, name: p.category.name, item: `${siteUrl()}${p.category.path}` }] : []),
          { "@type": "ListItem", position: p.category ? 4 : 3, name: p.name },
        ],
      },
    ],
  };

  const hasMain = Boolean(p.keyFeatures.length || p.fullDescription || p.specs.length || p.intendedUse || p.safetyInfo || p.warrantyInfo);
  const docsAside = p.documents.length ? (

            <aside className="product-docs" aria-labelledby="pdoc">
              <h2 id="pdoc">{t("product.documents")}</h2>
              <ul>
                {p.documents.map((d) => d.file ? (
                  <li key={d.id}>
                    <a href={d.file.url} download className="doc-link">
                      <Icon name="book" />
                      <span>
                        <strong>{d.title}</strong>
                        <span className="doc-meta">PDF · {fmtSize(d.file.sizeBytes)}{langName(d.language) ? ` · ${langName(d.language)}` : ""}</span>
                      </span>
                      <span className="visually-hidden">{t("product.download")}</span>
                    </a>
                  </li>
                ) : null)}
              </ul>
            </aside>
            ) : null;

  return (
    <SiteFrame site={site} alternates={p.alternates}>
      {/* nosemgrep: react-dangerouslysetinnerhtml -- JSON-LD from our own data, "<" escaped */}
        <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="container-wide product-page">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <ol>
            <li><a href={site.systemPaths.home ?? `/${locale}`}>{t("common.home")}</a></li>
            <li><a href={base}>{t("catalogue.title")}</a></li>
            {p.category ? <li><a href={p.category.path}>{p.category.name}</a></li> : null}
            <li aria-current="page">{p.name}</li>
          </ol>
        </nav>

        <div className="product-top">
          <Gallery images={p.images} name={p.name} labels={{ gallery: t("product.gallery"), zoom: t("product.zoom"), image: t("product.image"), close: t("common.close") }} />
          <div className="product-summary">
            <p className="product-maker">{p.manufacturer.name}</p>
            <h1>{p.name}</h1>
            {p.shortDescription ? <p className="lead">{p.shortDescription}</p> : null}
            <div className="product-meta">
              <AvailabilityBadge value={p.availability} t={t} />
              {p.saleEnabled ? <span className="chip">{t("product.forPurchase")}</span> : null}
              {p.rentalEnabled ? <span className="chip">{t("product.forRental")}</span> : null}
              {p.maintenanceEnabled ? <span className="chip chip-outline"><Icon name="wrench" />{t("product.maintenance")}</span> : null}
            </div>
            <dl className="product-facts">
              <div><dt>{t("product.manufacturer")}</dt><dd>{p.manufacturer.name}</dd></div>
              {p.modelNumber ? <div><dt>{t("product.model")}</dt><dd>{p.modelNumber}</dd></div> : null}
              {p.sku ? <div><dt>{t("product.sku")}</dt><dd>{p.sku}</dd></div> : null}
              {p.category ? <div><dt>{t("product.category")}</dt><dd><a href={p.category.path}>{p.category.name}</a></dd></div> : null}
            </dl>
            <div className="product-cta">
              {formLink("SALES_QUOTE", "product.quoteSubject") ? <a className="btn btn-primary" href={formLink("SALES_QUOTE", "product.quoteSubject")}>{t("product.requestQuote")}</a> : null}
              {rentOnline ? <a className="btn btn-secondary" href="#huren">{t("product.requestRental")}</a> : p.rentalEnabled && formLink("RENTAL", "product.rentalSubject") ? <a className="btn btn-secondary" href={formLink("RENTAL", "product.rentalSubject")}>{t("product.requestRental")}</a> : null}
              {p.maintenanceEnabled && serviceLink ? <a className="btn btn-secondary" href={serviceLink}>{t("product.requestMaintenance")}</a> : null}
              {contact.customerServicePhone ? (
                <a className="btn btn-ghost-dark" href={telHref(contact.customerServicePhone)}><Icon name="phone" />{t("product.contactExpert")}: {contact.customerServicePhone}</a>
              ) : null}
            </div>
            <p className="product-note"><Icon name="info" />{t("product.medicalNote")}</p>
            {!hasMain ? docsAside : null}
          </div>
        </div>

        <div className={hasMain ? "product-details" : undefined}>
          <div className="product-main">
            {p.keyFeatures.length ? (
              <section aria-labelledby="pf">
                <h2 id="pf">{t("product.keyFeatures")}</h2>
                <ul className="check-list">{p.keyFeatures.map((f) => <li key={f}><Icon name="check" />{f}</li>)}</ul>
              </section>
            ) : null}
            {p.fullDescription ? (
              <section aria-labelledby="pd">
                <h2 id="pd">{t("product.description")}</h2>
                {/* nosemgrep: react-dangerouslysetinnerhtml -- sanitised with sanitizeRichText when saved (API catalogue service) */}
                <div className="prose" dangerouslySetInnerHTML={{ __html: p.fullDescription }} />
              </section>
            ) : null}
            {p.specs.length ? (
              <section aria-labelledby="ps">
                <h2 id="ps">{t("product.specs")}</h2>
                <table className="spec-table">
                  <caption className="visually-hidden">{t("product.specs")}: {p.name}</caption>
                  {specGroups.map((g) => (
                    <tbody key={g}>
                      {p.specs.filter((s) => s.group === g).map((s) => (
                        <tr key={s.label}><th scope="row">{s.label}</th><td>{fmtValue(s.value, s.unit)}</td></tr>
                      ))}
                    </tbody>
                  ))}
                </table>
                <p className="small-note">{t("product.specsNote")}</p>
              </section>
            ) : null}
            {p.intendedUse ? <section aria-labelledby="pu"><h2 id="pu">{t("product.intendedUse")}</h2><p className="pre">{p.intendedUse}</p></section> : null}
            {p.safetyInfo ? <section aria-labelledby="psf" className="safety-box"><h2 id="psf"><Icon name="shield" />{t("product.safety")}</h2><p className="pre">{p.safetyInfo}</p></section> : null}
            {p.warrantyInfo ? <section aria-labelledby="pw"><h2 id="pw">{t("product.warranty")}</h2><p className="pre">{p.warrantyInfo}</p></section> : null}
          </div>
          {hasMain ? docsAside : null}
        </div>

        {rentOnline ? (
          <section className="section-tight" id="huren">
            <RentalRequestForm productId={p.id} productName={p.name} labels={labels} locale={locale} privacyHref={site.systemPaths.privacy} />
          </section>
        ) : null}
        {p.related.length ? (
          <section className="section-tight" aria-labelledby="pr">
            <h2 id="pr">{t("product.related")}</h2>
            <ul className="product-grid product-grid-grid">
              {p.related.map((r) => <li key={r.id}><ProductCard p={r} t={t} /></li>)}
            </ul>
          </section>
        ) : null}
        <p className="small-note"><a href={base}>← {t("catalogue.allProducts")}</a></p>
      </div>
    </SiteFrame>
  );
}

export { fmt };

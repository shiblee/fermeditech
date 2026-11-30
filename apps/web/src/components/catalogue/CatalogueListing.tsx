import { getCategories, getListing, listingSegment } from "@/lib/catalogue";
import type { SiteData } from "@/lib/types";
import { tr } from "@/lib/format";
import { SiteFrame } from "../site/SiteFrame";
import { Icon } from "../Icon";
import { ProductCard } from "./ProductCard";
import { CompareBar } from "./CompareToggle";
import { FilterToggle } from "./FilterToggle";

export type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? v.split(",") : []).filter(Boolean);

export const fmt = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

export function infoMailto(site: SiteData, subjectTemplate: string) {
  const email = site.settings.contact.customerServiceEmail;
  return email ? `mailto:${email}?subject=${encodeURIComponent(subjectTemplate).replace(encodeURIComponent("{name}"), "{name}")}` : undefined;
}

export async function CatalogueListing({ site, locale, categorySlug, searchParams }: { site: SiteData; locale: string; categorySlug?: string; searchParams: SearchParams }) {
  const t = tr(site.strings);
  const seg = listingSegment(locale);
  const base = `/${locale}/${seg}`;
  const view = one(searchParams.view) === "list" ? "list" : "grid";
  const params = {
    category: categorySlug,
    q: one(searchParams.q),
    manufacturer: many(searchParams.manufacturer).join(","),
    availability: many(searchParams.availability).join(","),
    available: one(searchParams.available),
    sort: one(searchParams.sort),
    ...Object.fromEntries(Object.entries(searchParams).filter(([k]) => /^spec_[a-z0-9_]+$/.test(k)).map(([k, v]) => [k, one(v)])),
    page: one(searchParams.page),
    pageSize: "12",
  };
  const [listing, categories] = await Promise.all([getListing(locale, params), getCategories(locale)]);
  if (!listing) return null;
  const action = categorySlug ? `${base}/c/${categorySlug}` : base;
  const category = categories.find((c) => c.slug === categorySlug);
  const selectedManu = new Set(many(searchParams.manufacturer));
  const selectedAvail = new Set(many(searchParams.availability));
  const specParams = Object.keys(params).filter((k) => k.startsWith("spec_"));
  const hasFilters = Boolean(params.q || params.manufacturer || params.availability || params.available || specParams.some((k) => (params as Record<string, string | undefined>)[k]));

  const qsFor = (patch: Record<string, string | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(searchParams)) for (const x of Array.isArray(v) ? v : v ? [v] : []) qs.append(k, x);
    for (const [k, v] of Object.entries(patch)) {
      qs.delete(k);
      if (v) qs.set(k, v);
    }
    const s = qs.toString();
    return s ? `?${s}` : "";
  };

  const otherLocales = site.languages.filter((l) => l.code !== locale);
  const alternates = [
    { locale, path: action },
    ...otherLocales.map((l) => {
      const alt = category?.alternates.find((a) => a.locale === l.code);
      return { locale: l.code, path: categorySlug ? alt?.path ?? `/${l.code}/${listingSegment(l.code)}` : `/${l.code}/${listingSegment(l.code)}` };
    }),
  ];
  // "More information" opens the contact form pre-filled (product id is added per card).
  const mailto = site.systemPaths.contact ? `${site.systemPaths.contact}?type=PRODUCT_INFO&product={id}&subject=${encodeURIComponent(t("product.infoSubject")).replace(encodeURIComponent("{name}"), "{name}")}#contactformulier` : infoMailto(site, t("product.infoSubject"));

  return (
    <SiteFrame site={site} alternates={alternates}>
      <div className="page-hero">
        <div className="container-wide">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <ol>
              <li><a href={site.systemPaths.home ?? `/${locale}`}>{t("common.home")}</a></li>
              {category ? <li><a href={base}>{t("catalogue.title")}</a></li> : null}
              <li aria-current="page">{category?.name ?? t("catalogue.title")}</li>
            </ol>
          </nav>
          <h1>{category?.name ?? t("catalogue.title")}</h1>
          <p className="lead">{category?.description || t("catalogue.intro")}</p>
        </div>
      </div>

      <div className="container-wide catalogue">
        <form method="get" action={action} className="catalogue-search" role="search">
          <label htmlFor="q" className="visually-hidden">{t("catalogue.search")}</label>
          <input id="q" name="q" type="search" defaultValue={params.q ?? ""} placeholder={t("catalogue.search")} />
          {[...selectedManu].map((m) => <input key={m} type="hidden" name="manufacturer" value={m} />)}
          {[...selectedAvail].map((a) => <input key={a} type="hidden" name="availability" value={a} />)}
          {params.available ? <input type="hidden" name="available" value={params.available} /> : null}
          <button className="btn btn-primary"><Icon name="search" />{t("catalogue.searchButton")}</button>
        </form>

        <div className="catalogue-layout">
          <aside className="filters" id="catalogue-filters" aria-labelledby="filters-heading">
            <h2 id="filters-heading" className="filters-title">{t("catalogue.filters")}</h2>
            <nav aria-label={t("catalogue.category")} className="filter-group">
              <h3>{t("catalogue.category")}</h3>
              <ul className="filter-links">
                <li><a href={`${base}${qsFor({ page: undefined })}`} aria-current={!categorySlug ? "page" : undefined}>{t("catalogue.allCategories")}</a></li>
                {categories.filter((c) => c.productCount > 0).map((c) => (
                  <li key={c.id}>
                    <a href={`${c.path}${qsFor({ page: undefined })}`} aria-current={c.slug === categorySlug ? "page" : undefined}>
                      {c.name} <span className="count">({c.productCount})</span>
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <form method="get" action={action}>
              {params.q ? <input type="hidden" name="q" value={params.q} /> : null}
              {view === "list" ? <input type="hidden" name="view" value="list" /> : null}
              <fieldset className="filter-group">
                <legend>{t("catalogue.purpose")}</legend>
                {[["", t("catalogue.purposeAll")], ["purchase", t("catalogue.purposePurchase")], ["rental", t("catalogue.purposeRental")]].map(([v, l]) => (
                  <label key={v} className="filter-check"><input type="radio" name="available" value={v} defaultChecked={(params.available ?? "") === v} />{l}</label>
                ))}
              </fieldset>
              {listing.facets.manufacturers.length ? (
                <fieldset className="filter-group">
                  <legend>{t("catalogue.manufacturer")}</legend>
                  {listing.facets.manufacturers.map((m) => (
                    <label key={m.slug} className="filter-check">
                      <input type="checkbox" name="manufacturer" value={m.slug} defaultChecked={selectedManu.has(m.slug)} />
                      {m.name} <span className="count">({m.count})</span>
                    </label>
                  ))}
                </fieldset>
              ) : null}
              {listing.facets.availability.length ? (
                <fieldset className="filter-group">
                  <legend>{t("catalogue.availability")}</legend>
                  {listing.facets.availability.map((a) => (
                    <label key={a.value} className="filter-check">
                      <input type="checkbox" name="availability" value={a.value} defaultChecked={selectedAvail.has(a.value)} />
                      {t(`availability.${a.value}`)} <span className="count">({a.count})</span>
                    </label>
                  ))}
                </fieldset>
              ) : null}
              {listing.facets.specs.map((f) => (
                <fieldset key={f.key} className="filter-group">
                  <legend>{f.label}</legend>
                  {f.dataType === "BOOLEAN" ? (
                    <label className="filter-check">
                      <input type="checkbox" name={`spec_${f.key}`} value="true" defaultChecked={one(searchParams[`spec_${f.key}`]) === "true"} />
                      {f.label} <span className="count">({f.count})</span>
                    </label>
                  ) : (
                    <label className="filter-check" style={{ flexWrap: "wrap" }}>
                      <span>{t("catalogue.max")}</span>
                      <input type="number" name={`spec_${f.key}_max`} step="any" min={f.min} max={f.max} defaultValue={one(searchParams[`spec_${f.key}_max`]) ?? ""} style={{ width: 110, minHeight: 40, padding: "0 8px", border: "1px solid var(--color-border-strong)", borderRadius: 8 }} aria-label={`${f.label} ${t("catalogue.max")}${f.unit ? ` (${f.unit})` : ""}`} />
                      {f.unit ? <span className="count">{f.unit}</span> : null}
                    </label>
                  )}
                </fieldset>
              ))}
              <div className="filter-actions">
                <button className="btn btn-primary btn-sm">{t("catalogue.applyFilters")}</button>
                {hasFilters ? <a className="btn btn-secondary btn-sm" href={action}>{t("catalogue.clearFilters")}</a> : null}
              </div>
            </form>
          </aside>

          <section aria-labelledby="results-heading" className="results">
            <div className="results-bar">
              <FilterToggle label={t("catalogue.filters")} closeLabel={t("common.close")} />
              <h2 id="results-heading" className="results-count" aria-live="polite">{fmt(t("catalogue.results"), { n: listing.total })}</h2>
              <form method="get" action={action} className="results-sort">
                {Object.entries(searchParams).flatMap(([k, v]) => (k === "sort" || k === "page" ? [] : (Array.isArray(v) ? v : v ? [v] : []).map((x, i) => <input key={`${k}-${i}`} type="hidden" name={k} value={x} />)))}
                <label htmlFor="sort">{t("catalogue.sort")}</label>
                <select id="sort" name="sort" defaultValue={params.sort ?? "featured"}>
                  <option value="featured">{t("catalogue.sortFeatured")}</option>
                  <option value="name">{t("catalogue.sortName")}</option>
                  <option value="manufacturer">{t("catalogue.sortManufacturer")}</option>
                </select>
                <button className="btn btn-secondary btn-sm">{t("catalogue.applyFilters")}</button>
              </form>
              <div className="view-toggle" role="group" aria-label={`${t("catalogue.viewGrid")} / ${t("catalogue.viewList")}`}>
                <a href={`${action}${qsFor({ view: undefined })}`} aria-current={view === "grid" ? "true" : undefined}>{t("catalogue.viewGrid")}</a>
                <a href={`${action}${qsFor({ view: "list" })}`} aria-current={view === "list" ? "true" : undefined}>{t("catalogue.viewList")}</a>
              </div>
            </div>

            {listing.items.length === 0 ? (
              <div className="empty-state">
                <Icon name="search" />
                <h3>{t("catalogue.noResults")}</h3>
                <p>{t("catalogue.noResultsText")}</p>
                <div className="btn-row-center">
                  {hasFilters ? <a className="btn btn-secondary" href={action}>{t("catalogue.clearFilters")}</a> : null}
                  {site.systemPaths.contact ? <a className="btn btn-primary" href={site.systemPaths.contact}>{t("footer.contact")}</a> : null}
                </div>
              </div>
            ) : (
              <ul className={`product-grid product-grid-${view}`}>
                {listing.items.map((p) => (
                  <li key={p.id}>
                    <ProductCard p={p} t={t} view={view} infoHref={mailto} compareLabels={{ add: t("catalogue.compareAdd"), max: t("catalogue.compareMax") }} />
                  </li>
                ))}
              </ul>
            )}

            {listing.pageCount > 1 ? (
              <nav className="pager" aria-label={fmt(t("catalogue.page"), { p: listing.page, n: listing.pageCount })}>
                {listing.page > 1 ? <a className="btn btn-secondary btn-sm" rel="prev" href={`${action}${qsFor({ page: String(listing.page - 1) })}`}>{t("catalogue.previous")}</a> : <span />}
                <span>{fmt(t("catalogue.page"), { p: listing.page, n: listing.pageCount })}</span>
                {listing.page < listing.pageCount ? <a className="btn btn-secondary btn-sm" rel="next" href={`${action}${qsFor({ page: String(listing.page + 1) })}`}>{t("catalogue.next")}</a> : <span />}
              </nav>
            ) : null}
          </section>
        </div>
      </div>
      <CompareBar compareBase={`${base}/${locale === "nl" ? "vergelijken" : "compare"}`} labels={{ selected: t("catalogue.compareSelected"), compare: t("catalogue.compare"), clear: t("catalogue.compareClear") }} />
    </SiteFrame>
  );
}

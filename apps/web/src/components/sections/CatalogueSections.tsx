import { getFeatured, getSupported, listingSegment } from "@/lib/catalogue";
import type { SiteData } from "@/lib/types";
import { tr } from "@/lib/format";
import { ProductCard } from "../catalogue/ProductCard";

/** Renders nothing when no product is live, so the homepage never shows an empty block. */
export async function FeaturedProducts({ data, site }: { data: { title: string; intro: string; productIds: string[]; limit: number; showAllLink: boolean }; site: SiteData }) {
  const items = await getFeatured(site.locale, data.productIds ?? [], data.limit ?? 6);
  if (!items.length) return null;
  const t = tr(site.strings);
  return (
    <section className="section">
      <div className="container">
        <div className="section-head-row">
          <div className="section-head">
            {data.title ? <h2>{data.title}</h2> : null}
            {data.intro ? <p>{data.intro}</p> : null}
          </div>
          {data.showAllLink ? <a className="btn btn-secondary" href={`/${site.locale}/${listingSegment(site.locale)}`}>{t("catalogue.allProducts")}</a> : null}
        </div>
        <ul className="product-grid product-grid-featured">
          {items.map((p) => <li key={p.id}><ProductCard p={p} t={t} /></li>)}
        </ul>
      </div>
    </section>
  );
}

export async function SupportedEquipment({ data, site }: { data: { title: string; intro: string }; site: SiteData }) {
  const items = await getSupported(site.locale);
  if (!items.length) return null;
  const t = tr(site.strings);
  const byMaker = new Map<string, typeof items>();
  for (const i of items) byMaker.set(i.manufacturer, [...(byMaker.get(i.manufacturer) ?? []), i]);
  return (
    <section className="section-tight">
      <div className="container">
        {data.title ? <h2>{data.title}</h2> : null}
        {data.intro ? <p className="section-intro">{data.intro}</p> : null}
        <div className="supported-grid">
          {[...byMaker.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([maker, list]) => (
            <div key={maker} className="supported-card">
              <h3>{maker}</h3>
              <ul>
                {list.map((i) => <li key={i.id}>{i.path ? <a href={i.path}>{i.name}</a> : i.name}</li>)}
              </ul>
            </div>
          ))}
        </div>
        {site.systemPaths.contact ? <p className="small-note"><a href={site.systemPaths.contact}>{t("supported.notListed")}</a></p> : null}
      </div>
    </section>
  );
}

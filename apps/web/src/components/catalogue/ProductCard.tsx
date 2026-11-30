import type { ProductCardData } from "@/lib/catalogue";
import { Icon } from "../Icon";
import { CompareToggle } from "./CompareToggle";
import { Picture } from "@/components/Picture";

const AVAIL_ICON: Record<string, string> = {
  IN_STOCK: "check", LIMITED_STOCK: "clock", OUT_OF_STOCK: "close", ON_REQUEST: "mail", RENTAL_ONLY: "truck", COMING_SOON: "clock", DISCONTINUED: "close",
};

/** Availability is always shown with an icon and text, never colour alone (WCAG 1.4.1). */
export function AvailabilityBadge({ value, t }: { value: string; t: (k: string) => string }) {
  return (
    <span className={`avail avail-${value}`}>
      <Icon name={AVAIL_ICON[value] ?? "info"} />
      {t(`availability.${value}`)}
    </span>
  );
}

export function ProductCard({ p, t, view = "grid", compareLabels, infoHref }: {
  p: ProductCardData; t: (k: string) => string; view?: "grid" | "list";
  compareLabels?: { add: string; max: string }; infoHref?: string;
}) {
  return (
    <article className={`product-card product-card-${view}`}>
      <a href={p.path} className="product-media" tabIndex={-1} aria-hidden="true">
        {p.image ? (
          <Picture avifSrcSet={p.image.avifSrcSet} src={p.image.small} srcSet={p.image.srcSet || undefined} sizes={view === "list" ? "200px" : "(max-width: 700px) 90vw, 360px"} alt="" loading="lazy" decoding="async" width={p.image.width ?? 640} height={p.image.height ?? 480} />
        ) : (
          <span className="product-media-empty"><Icon name="pulse" /></span>
        )}
        {p.isFeatured ? <span className="ribbon">{t("catalogue.featured")}</span> : null}
      </a>
      <div className="product-body">
        <p className="product-maker">{p.manufacturer}{p.modelNumber ? ` · ${p.modelNumber}` : ""}</p>
        <h3><a href={p.path}>{p.name}</a></h3>
        {p.shortDescription ? <p className="product-desc">{p.shortDescription}</p> : null}
        <div className="product-meta">
          <AvailabilityBadge value={p.availability} t={t} />
          {p.saleEnabled ? <span className="chip">{t("product.forPurchase")}</span> : null}
          {p.rentalEnabled ? <span className="chip">{t("product.forRental")}</span> : null}
        </div>
        <div className="product-actions">
          <a className="btn btn-primary btn-sm" href={p.path}>{t("catalogue.viewProduct")}<span className="visually-hidden">: {p.name}</span></a>
          {infoHref ? <a className="btn btn-secondary btn-sm" href={infoHref.replace("{name}", encodeURIComponent(p.name)).replace("{id}", p.id)}>{t("catalogue.requestInfo")}<span className="visually-hidden">: {p.name}</span></a> : null}
          {compareLabels ? <CompareToggle id={p.id} name={p.name} label={compareLabels.add} maxText={compareLabels.max} /> : null}
        </div>
      </div>
    </article>
  );
}

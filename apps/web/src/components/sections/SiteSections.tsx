import type { SiteData } from "@/lib/types";
import { getPartners } from "@/lib/server-api";
import { telHref, tr } from "@/lib/format";
import { ServiceRequestForm } from "./ServiceRequestForm";
import { HolidayRequestForm } from "./HolidayRequestForm";
import { TrainingCatalogue } from "./TrainingCatalogue";
import { PrivacyRequestForm } from "./PrivacyRequestForm";
import { ContactForm } from "./ContactForm";
import { MapEmbed } from "./MapEmbed";
import { PartnerLogos } from "./Partners";
import { Icon } from "../Icon";

const pick = (strings: Record<string, string>, prefixes: string[]) =>
  Object.fromEntries(Object.entries(strings).filter(([k]) => prefixes.some((p) => k.startsWith(p))));

export function ContactFormSection({ data, site }: { data: { title: string; intro: string; inquiryType: string }; site: SiteData }) {
  const phone = site.settings.contact.emergencyPhone;
  return (
    <section className="section-tight section-form" id="contactformulier">
      <div className="container">
        <ContactForm
          labels={pick(site.strings, ["form."])}
          locale={site.locale}
          inquiryType={data.inquiryType}
          privacyHref={site.systemPaths.privacy}
          emergencyPhone={phone || undefined}
          emergencyHref={phone ? telHref(phone) : undefined}
          title={data.title}
          intro={data.intro}
        />
      </div>
    </section>
  );
}

export function ServiceRequestSection({ data, site }: { data: { title: string; intro: string; defaultType: string; showTypeChoice: boolean }; site: SiteData }) {
  const phone = site.settings.contact.emergencyPhone;
  return (
    <section className="section-tight" id="service-aanvragen">
      <div className="container">
        <ServiceRequestForm
          labels={pick(site.strings, ["form.", "svc."])}
          locale={site.locale}
          defaultType={data.defaultType}
          showTypeChoice={data.showTypeChoice}
          privacyHref={site.systemPaths.privacy}
          emergencyPhone={phone || undefined}
          emergencyHref={phone ? telHref(phone) : undefined}
          title={data.title}
          intro={data.intro}
        />
      </div>
    </section>
  );
}

export function HolidayRequestSection({ data, site }: { data: { title: string; intro: string }; site: SiteData }) {
  if (!site.settings.features?.holidayDelivery) return null; // switched off: the page shows its phone details instead
  return (
    <section className="section-tight" id="aanvragen">
      <div className="container">
        <HolidayRequestForm labels={pick(site.strings, ["form.", "svc.", "hol."])} locale={site.locale} privacyHref={site.systemPaths.privacy}
          holidayPhone={site.settings.contact.holidayPhone || site.settings.contact.emergencyPhone || undefined} title={data.title} intro={data.intro} />
      </div>
    </section>
  );
}

export function TrainingCatalogueSection({ data, site }: { data: { title: string; intro: string }; site: SiteData }) {
  return <TrainingCatalogue labels={pick(site.strings, ["form.", "svc.", "trn.", "common."])} locale={site.locale} privacyHref={site.systemPaths.privacy} enabled={Boolean(site.settings.features?.trainingBookings)} title={data.title} intro={data.intro} />;
}

export function PrivacyRequestSection({ data, site }: { data: { title: string; intro: string }; site: SiteData }) {
  return <section className="section-tight" id="privacyverzoek"><div className="container"><PrivacyRequestForm labels={pick(site.strings, ["form.", "priv."])} locale={site.locale} title={data.title} intro={data.intro} /></div></section>;
}

export function MapSection({ data, site }: { data: { title: string; intro: string; showAddress: boolean }; site: SiteData }) {
  const loc = site.settings.location;
  if (!loc) return null;
  const t = tr(site.strings);
  const { address, company, texts, contact } = site.settings;
  const q = encodeURIComponent(`${address.street}, ${address.postalCode} ${address.city}`);
  return (
    <section className="section-tight">
      <div className="container map-section">
        {data.showAddress ? (
          <div className="map-info">
            {data.title ? <h2>{data.title}</h2> : null}
            {data.intro ? <p>{data.intro}</p> : null}
            <address>
              <strong>{company.legalName || company.name}</strong>
              <br />{address.street}
              <br />{address.postalCode} {address.city}
            </address>
            {texts.openingHours ? <p className="map-hours"><Icon name="clock" />{texts.openingHours}</p> : null}
            {contact.customerServicePhone ? <p className="map-hours"><Icon name="phone" /><a href={telHref(contact.customerServicePhone)}>{contact.customerServicePhone}</a></p> : null}
            <a className="btn btn-secondary" href={`https://www.openstreetmap.org/directions?route=%3B${loc.lat}%2C${loc.lng}`} target="_blank" rel="noopener noreferrer">
              <Icon name="mapPin" />{t("map.route")}<span className="visually-hidden"> ({q})</span>
            </a>
          </div>
        ) : null}
        <MapEmbed lat={loc.lat} lng={loc.lng} zoom={loc.zoom} title={t("map.title").replace("{name}", company.name)} labels={{ load: t("map.load"), consent: t("map.consent"), openOsm: t("map.openOsm") }} />
      </div>
    </section>
  );
}

export async function PartnersSection({ data, site, compact }: { data: { title: string; intro: string; style: "marquee" | "grid" }; site: SiteData; compact?: boolean }) {
  const partners = await getPartners(site.locale);
  const t = tr(site.strings);
  return <PartnerLogos partners={partners} style={data.style} title={data.title} intro={data.intro} compact={compact} pauseLabels={{ pause: t("partners.pause"), play: t("partners.play") }} />;
}

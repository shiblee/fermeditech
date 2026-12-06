import type { PublicSection, SiteData } from "@/lib/types";
import { telHref, tr } from "@/lib/format";
import { Icon } from "../Icon";
import { Hero } from "./Hero";
import { FeaturedProducts, SupportedEquipment } from "./CatalogueSections";
import { CertificatesSection, ContactFormSection, HolidayRequestSection, MapSection, PartnersSection, ServiceRequestSection } from "./SiteSections";

/** Renders the predefined page-builder sections. Unknown types are skipped (never break the page). */
export function Sections({ sections, site, heroIsPageHeading = false }: { sections: PublicSection[]; site: SiteData; heroIsPageHeading?: boolean }) {
  const t = tr(site.strings);
  return (
    <>
      {sections.map((s, index) => {
        const d = s.data;
        switch (s.type) {
          case "hero":
            return <Hero key={s.id} slides={d.slides} emergencyPhone={site.settings.contact.emergencyPhone} emergencyLabel={t("contact.emergency")} asPageHeading={heroIsPageHeading && index === 0} />;
          case "quickLinks":
            return (
              <section key={s.id} className={index > 0 && sections[index - 1]?.type === "hero" ? "quick-links" : "section-tight"} aria-label={d.title || undefined}>
                <div className="container">
                  {d.title && !(index > 0 && sections[index - 1]?.type === "hero") ? <h2>{d.title}</h2> : <h2 className="visually-hidden">{d.title}</h2>}
                  <div className="quick-grid">
                    {d.items.map((i: any, k: number) => (
                      <a key={k} className="quick-card" href={i.href}>
                        <span className="icon-circle"><Icon name={i.icon} /></span>
                        <span>
                          <strong>{i.title}</strong>
                          {i.text ? <span className="sub">{i.text}</span> : null}
                        </span>
                        <Icon name="arrowRight" className="arrow" />
                      </a>
                    ))}
                  </div>
                </div>
              </section>
            );
          case "serviceCards":
            return (
              <section key={s.id} className="section">
                <div className="container">
                  {d.title || d.intro ? (
                    <div className="section-head">
                      {d.title ? <h2>{d.title}</h2> : null}
                      {d.intro ? <p>{d.intro}</p> : null}
                    </div>
                  ) : null}
                  <ul className="card-grid" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                    {d.items.map((i: any, k: number) => (
                      <li key={k} className="service-card">
                        {i.image?.url ? <img src={i.image.url} alt={i.image.alt ?? ""} loading="lazy" width={640} height={360} /> : <span className="icon-circle"><Icon name={i.icon} /></span>}
                        {/* No section title: the cards are the next heading level below the page's h1. */}
                        {d.title ? <h3><a href={i.href}>{i.title}</a></h3> : <h2><a href={i.href}>{i.title}</a></h2>}
                        {i.text ? <p>{i.text}</p> : null}
                        <span className="more" aria-hidden="true">{t("common.readMore")} <Icon name="arrowRight" /></span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            );
          case "trust":
            return (
              <section key={s.id} className="section section-white">
                <div className="container">
                  {d.title ? <div className="section-head"><h2>{d.title}</h2></div> : null}
                  <ul className="trust-grid" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                    {d.items.map((i: any, k: number) => (
                      <li key={k} className="trust-item">
                        <span className="icon-circle"><Icon name={i.icon} /></span>
                        <div>
                          <h3>{i.title}</h3>
                          {i.text ? <p>{i.text}</p> : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            );
          case "richText":
            return (
              <section key={s.id} className="section-tight">
                <div className="container">
                  {d.title ? <h2>{d.title}</h2> : null}
                  {/* HTML is sanitized on the server with a strict allow-list before it is stored. */}
                  <div className="prose" dangerouslySetInnerHTML={{ __html: d.html }} />
                </div>
              </section>
            );
          case "cta":
            return (
              <section key={s.id} className="section-tight">
                <div className="container">
                  <div className={`cta-band cta-${d.tone}`}>
                    <div>
                      <h2>{d.title}</h2>
                      {d.text ? <p>{d.text}</p> : null}
                    </div>
                    <div className="actions">
                      <a className={`btn ${d.tone === "light" ? "btn-primary" : "btn-white"}`} href={d.primary.href}>{d.primary.label}</a>
                      {d.secondary ? (
                        <a className={`btn ${d.tone === "light" ? "btn-secondary" : "btn-ghost-light"}`} href={d.secondary.href}>{d.secondary.label}</a>
                      ) : null}
                    </div>
                  </div>
                </div>
              </section>
            );
          case "faq":
            return (
              <section key={s.id} className="section-tight">
                <div className="container faq">
                  <h2>{d.title || t("faq.title")}</h2>
                  {d.items.map((i: any, k: number) => (
                    <details key={k}>
                      <summary>
                        {i.question}
                        <Icon name="plus" />
                      </summary>
                      <div className="answer">{i.answer}</div>
                    </details>
                  ))}
                </div>
              </section>
            );
          case "contactInfo":
            return <ContactInfo key={s.id} data={d} site={site} />;
          case "emergency":
            return (
              <section key={s.id} className="section-tight">
                <div className="container emergency-panel">
                  <div className="emergency-call">
                    <h2>{d.title}</h2>
                    {d.text ? <p>{d.text}</p> : null}
                    {site.settings.contact.emergencyPhone ? (
                      <a className="emergency-number" href={telHref(site.settings.contact.emergencyPhone)}>
                        <Icon name="phone" />
                        {site.settings.contact.emergencyPhone}
                      </a>
                    ) : null}
                  </div>
                  <div className="medical-notice" role="note">
                    <Icon name="alert" />
                    <div>
                      <strong>112</strong>
                      <p>{d.medicalNotice}</p>
                    </div>
                  </div>
                </div>
              </section>
            );
          case "featuredProducts":
            return <FeaturedProducts key={s.id} data={d} site={site} />;
          case "supportedEquipment":
            return <SupportedEquipment key={s.id} data={d} site={site} />;
          case "contactForm":
            return <ContactFormSection key={s.id} data={d} site={site} />;
          case "holidayRequestForm":
            return <HolidayRequestSection key={s.id} data={d} site={site} />;
          case "serviceRequestForm":
            return <ServiceRequestSection key={s.id} data={d} site={site} />;
          case "map":
            return <MapSection key={s.id} data={d} site={site} />;
          case "partners":
            return <PartnersSection key={s.id} data={d} site={site} />;
          case "certificates":
            return <CertificatesSection key={s.id} data={d} site={site} />;
          default:
            return null;
        }
      })}
    </>
  );
}

function ContactInfo({ data, site }: { data: { title: string; showEmergency: boolean; showHours: boolean }; site: SiteData }) {
  const t = tr(site.strings);
  const { contact, address, texts } = site.settings;
  return (
    <section className="section-tight">
      <div className="container">
        {data.title ? <h2>{data.title}</h2> : null}
        <div className="contact-grid">
          {data.showEmergency && contact.emergencyPhone ? (
            <div className="contact-card is-emergency">
              <h3><span className="icon-circle"><Icon name="alert" /></span>{t("contact.emergency")}</h3>
              <dl>
                <div><dt>{t("contact.phone")}</dt><dd><a href={telHref(contact.emergencyPhone)}>{contact.emergencyPhone}</a></dd></div>
              </dl>
              {texts.emergencyMedicalNotice ? <p style={{ margin: "16px 0 0", fontSize: "1rem" }}>{texts.emergencyMedicalNotice}</p> : null}
            </div>
          ) : null}
          <div className="contact-card">
            <h3><span className="icon-circle"><Icon name="headset" /></span>{t("contact.customerService")}</h3>
            <dl>
              {contact.customerServicePhone ? <div><dt>{t("contact.phone")}</dt><dd><a href={telHref(contact.customerServicePhone)}>{contact.customerServicePhone}</a></dd></div> : null}
              {contact.customerServiceEmail ? <div><dt>{t("contact.email")}</dt><dd><a href={`mailto:${contact.customerServiceEmail}`}>{contact.customerServiceEmail}</a></dd></div> : null}
              {data.showHours && texts.openingHours ? <div><dt>{t("contact.hours")}</dt><dd>{texts.openingHours}</dd></div> : null}
            </dl>
          </div>
          {contact.holidayPhone || contact.holidayEmail ? (
            <div className="contact-card">
              <h3><span className="icon-circle"><Icon name="plane" /></span>{t("contact.holiday")}</h3>
              <dl>
                {contact.holidayPhone ? <div><dt>{t("contact.phone")}</dt><dd><a href={telHref(contact.holidayPhone)}>{contact.holidayPhone}</a></dd></div> : null}
                {contact.holidayEmail ? <div><dt>{t("contact.email")}</dt><dd><a href={`mailto:${contact.holidayEmail}`}>{contact.holidayEmail}</a></dd></div> : null}
              </dl>
            </div>
          ) : null}
          <div className="contact-card">
            <h3><span className="icon-circle"><Icon name="mapPin" /></span>{t("contact.address")}</h3>
            <address style={{ fontStyle: "normal" }}>
              {site.settings.company.legalName || site.settings.company.name}
              <br />
              {address.street}
              <br />
              {address.postalCode} {address.city}
            </address>
            {address.street ? (
              <a
                className="btn btn-secondary btn-sm contact-route"
                href={site.settings.location
                  ? `https://www.openstreetmap.org/directions?route=%3B${site.settings.location.lat}%2C${site.settings.location.lng}`
                  : `https://www.openstreetmap.org/search?query=${encodeURIComponent(`${address.street}, ${address.postalCode} ${address.city}`)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="mapPin" />{t("map.route")}
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

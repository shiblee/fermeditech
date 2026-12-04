import { Suspense, type ReactNode } from "react";
import type { Alternate, SiteData } from "@/lib/types";
import { telHref, tr } from "@/lib/format";
import { Icon } from "../Icon";
import { Brand } from "./Brand";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { MainNav } from "./MainNav";
import { PartnersSection } from "../sections/SiteSections";
import { Consent, ConsentLink } from "./Consent";

/** Header + announcements + main + footer. Rendered by each page so the language switcher knows its alternates. */
/** `hasPartnersSection`: the page shows its own partner block, so the site-wide strip is skipped. */
export function SiteFrame({ site, alternates, children, hasPartnersSection }: { site: SiteData; alternates: Alternate[]; children: ReactNode; hasPartnersSection?: boolean }) {
  const t = tr(site.strings);
  const { contact, company, texts, address } = site.settings;
  const locale = site.locale;
  const contactPath = site.systemPaths.contact;
  const footerMenus: [string, string][] = [
    ["footer_services", t("footer.services")],
    ["footer_resources", t("footer.resources")],
    ["footer_company", t("footer.company")],
    ["footer_legal", t("footer.legal")],
  ];
  const switcher = (
    <Suspense fallback={null}>
      <LanguageSwitcher current={locale} languages={site.languages} alternates={alternates} label={t("common.language")} />
    </Suspense>
  );

  return (
    <>
      <a className="skip-link" href="#main">{t("common.skipToContent")}</a>
      <div className="utility-bar">
        <div className="container-wide">
          <ul className="utility-list">
            {contact.customerServicePhone ? (
              <li>
                <Icon name="phone" />
                <span className="utility-hide-sm">{t("header.customerService")}:</span>
                <a href={telHref(contact.customerServicePhone)}>{contact.customerServicePhone}</a>
              </li>
            ) : null}
            {contact.customerServiceEmail ? (
              <li className="utility-hide-sm">
                <Icon name="mail" />
                <a href={`mailto:${contact.customerServiceEmail}`}>{contact.customerServiceEmail}</a>
              </li>
            ) : null}
            {texts.openingHours ? (
              <li className="utility-hide-sm">
                <Icon name="clock" />
                <span>{texts.openingHours}</span>
              </li>
            ) : null}
          </ul>
          <div className="utility-end">
            <a className="utility-portal" href="/portal">
              <Icon name="user" />
              <span>{locale === "en" ? "Customer portal" : "Klantportaal"}</span>
            </a>
            {switcher}
          </div>
        </div>
      </div>

      <header className="site-header">
        <div className="container-wide">
          <Brand locale={locale} name={company.name} tagline={texts.tagline} logoUrl={company.logoUrl} homeLabel={t("common.home")} />
          <MainNav items={site.menus.header ?? []} label={t("header.mainNav")} menuLabel={t("common.menu")} closeLabel={t("common.close")} />
          <div className="header-actions">
            {contactPath ? (
              <a className="btn btn-secondary btn-sm btn-request" href={contactPath}>{t("header.requestService")}</a>
            ) : null}
            {contact.emergencyPhone ? (
              <a className="btn btn-danger btn-sm btn-emergency" href={telHref(contact.emergencyPhone)}>
                <Icon name="phone" />
                <span className="label-long">{t("header.emergency")}</span>
                <span className="label-short" aria-hidden="true">24/7</span>
                <span className="visually-hidden">: {contact.emergencyPhone}</span>
              </a>
            ) : null}
          </div>
        </div>
      </header>

      {site.announcements.map((a) => (
        <div key={a.id} className={`announcement announcement-${a.severity}`} role={a.severity === "URGENT" ? "alert" : "status"}>
          <div className="container-wide">
            <Icon name={a.severity === "INFO" ? "info" : "alert"} />
            <p style={{ margin: 0 }}>
              {a.text} {a.linkLabel && a.linkUrl ? <a href={a.linkUrl}>{a.linkLabel}</a> : null}
            </p>
          </div>
        </div>
      ))}

      <main id="main" tabIndex={-1}>{children}</main>

      {site.settings.display?.partners?.sitewide && !hasPartnersSection ? (
        <PartnersSection data={{ title: t("partners.title"), intro: "", style: "marquee" }} site={site} compact />
      ) : null}

      <footer className="site-footer">
        <div className="container-wide">
          <div className="footer-grid">
            <div className="footer-contact">
              <Brand locale={locale} name={company.name} tagline={texts.tagline} logoUrl={company.logoUrl} homeLabel={t("common.home")} />
              {texts.description ? <p>{texts.description}</p> : null}
              <address style={{ fontStyle: "normal", marginTop: 16 }}>
                <p>
                  {address.street}
                  <br />
                  {address.postalCode} {address.city}
                </p>
                {contact.customerServicePhone ? (
                  <p>
                    {t("contact.customerService")}: <a href={telHref(contact.customerServicePhone)}>{contact.customerServicePhone}</a>
                  </p>
                ) : null}
                {contact.emergencyPhone ? (
                  <p className="emergency-line">
                    {t("contact.emergency")}: <a href={telHref(contact.emergencyPhone)}>{contact.emergencyPhone}</a>
                  </p>
                ) : null}
              </address>
            </div>
            {footerMenus.map(([key, heading]) =>
              site.menus[key]?.length ? (
                <nav key={key} aria-labelledby={`f-${key}`}>
                  <h2 id={`f-${key}`}>{heading}</h2>
                  <ul>
                    {site.menus[key]!.map((i) => (
                      <li key={i.id}>
                        <a href={i.href ?? "#"} {...(i.external ? { rel: "noopener noreferrer", target: "_blank" } : {})}>{i.label}</a>
                      </li>
                    ))}
                  </ul>
                </nav>
              ) : null,
            )}
          </div>
          <div className="footer-bottom">
            <span>
              © {new Date().getFullYear()} {(company.legalName || company.name).replace(/\.$/, "")}. {t("footer.rights")}
              {company.kvkNumber ? ` · KvK ${company.kvkNumber}` : ""}
              {company.vatNumber ? ` · BTW ${company.vatNumber}` : ""}
            </span>
            {texts.footerNote ? <span>{texts.footerNote}</span> : null}
            {site.settings.features?.analytics ? <ConsentLink label={t("consent.settings")} /> : null}
          </div>
        </div>
      </footer>
      {site.settings.features?.analytics ? <Consent labels={Object.fromEntries(Object.entries(site.strings).filter(([k]) => k.startsWith("consent.")))} privacyHref={site.systemPaths.privacy} /> : null}

      {contact.emergencyPhone ? (
        <div className="mobile-callbar">
          <a className="btn btn-danger" href={telHref(contact.emergencyPhone)}>
            <Icon name="phone" />
            {t("emergency.callNow")} 24/7
          </a>
          {contactPath ? (
            <a className="btn btn-secondary" href={contactPath}>{t("header.requestService")}</a>
          ) : (
            <a className="btn btn-secondary" href={telHref(contact.customerServicePhone)}>{t("header.customerService")}</a>
          )}
        </div>
      ) : null}
    </>
  );
}

import type { SiteData } from "@/lib/types";
import { telHref, tr } from "@/lib/format";
import { Icon } from "../Icon";

/** Shown to visitors while Settings → Features → Coming Soon is on. Signed-in staff see the real site. */
export function ComingSoon({ site }: { site: SiteData }) {
  const t = tr(site.strings);
  const { contact, texts, company } = site.settings;
  return (
    <main className="coming-soon" id="main">
      <div>
        <span className="brand" style={{ display: "inline-flex" }}>
          <span className="brand-mark" aria-hidden="true"><Icon name="pulse" /></span>
          <span>{company.name}</span>
        </span>
        <h1>{texts.comingSoonTitle || t("comingSoon.notice")}</h1>
        {texts.comingSoonText ? <p>{texts.comingSoonText}</p> : null}
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          {contact.emergencyPhone ? (
            <a className="btn btn-danger" href={telHref(contact.emergencyPhone)}>
              <Icon name="phone" />
              {t("contact.emergency")}: {contact.emergencyPhone}
            </a>
          ) : null}
          {contact.customerServiceEmail ? (
            <a className="btn btn-white" href={`mailto:${contact.customerServiceEmail}`}>
              <Icon name="mail" />
              {contact.customerServiceEmail}
            </a>
          ) : null}
        </div>
        {texts.emergencyMedicalNotice ? <p className="medical-line">{texts.emergencyMedicalNotice}</p> : null}
        <nav aria-label={t("common.language")} style={{ marginTop: 32 }}>
          <div className="lang-switch">
            {site.languages.map((l) => (
              <a key={l.code} href={`/${l.code}`} hrefLang={l.code} lang={l.code} aria-current={l.code === site.locale ? "true" : undefined} style={{ color: l.code === site.locale ? undefined : "#fff" }}>
                {l.code.toUpperCase()}
              </a>
            ))}
          </div>
        </nav>
      </div>
    </main>
  );
}

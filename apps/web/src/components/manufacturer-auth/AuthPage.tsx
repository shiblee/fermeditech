// Manufacturer sign-in pages inside the website: /nl/fabrikant/…, /en/manufacturer/… (D54).
// Same header and footer as the rest of the site; the forms are client components.
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSite } from "@/lib/server-api";
import { telHref } from "@/lib/format";
import { authLang, authPageFrom, authPath, tr, type AuthKey, type AuthPage } from "@/lib/manufacturer-auth";
import { SiteFrame } from "@/components/site/SiteFrame";
import { Icon } from "@/components/Icon";
import { ForgotForm, LoginForm, NewPasswordForm } from "./AuthForms";

export type AuthPageProps = { params: Promise<{ locale: string; page: string }> };

const TITLES: Record<AuthPage, AuthKey> = { login: "signIn", forgot: "forgotTitle", newPassword: "newTitle" };

export async function authMetadata(base: string, { params }: AuthPageProps): Promise<Metadata> {
  const { locale, page } = await params;
  const p = authPageFrom(locale, base, page);
  if (!p) return {};
  const lang = authLang(locale);
  return { title: `${tr(lang, TITLES[p])} · ${tr(lang, "label")} · Fermeditech`, robots: { index: false, follow: false } };
}

export async function ManufacturerAuthPage({ base, params }: AuthPageProps & { base: string }) {
  const { locale, page } = await params;
  const p = authPageFrom(locale, base, page);
  if (!p) notFound();
  const site = await getSite(locale);
  if (!site) notFound();
  const lang = authLang(locale);
  const t = (k: AuthKey) => tr(lang, k);
  const { contact } = site.settings;
  const Form = { login: LoginForm, forgot: ForgotForm, newPassword: NewPasswordForm }[p];
  const alternates = site.languages.filter((l) => l.code === "nl" || l.code === "en").map((l) => ({ locale: l.code, path: authPath(authLang(l.code), p) }));

  return (
    <SiteFrame site={site} alternates={alternates}>
      <section className="auth-section">
        <div className="container auth-layout">
          <div className="auth-main">
            <p className="auth-eyebrow"><Icon name="award" />{t("label")}</p>
            <Suspense fallback={<div className="form-card auth-card" aria-busy="true" />}>
              <Form lang={lang} />
            </Suspense>
            <p className="auth-secure"><Icon name="lock" />{t("secure")}</p>
          </div>

          <aside className="auth-aside" aria-label={t("helpTitle")}>
            {p === "login" ? (
              <div className="auth-benefits">
                <h2>{t("benefitsTitle")}</h2>
                <ul>
                  {([["cart", "benefit1"], ["mapPin", "benefit2"], ["clock", "benefit3"]] as const).map(([icon, key]) => (
                    <li key={key}><span className="auth-benefit-icon"><Icon name={icon} /></span>{t(key)}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="auth-help">
              <h2>{t("helpTitle")}</h2>
              <p>{t("helpText")}</p>
              {contact.customerServicePhone ? (
                <p className="auth-help-line"><Icon name="phone" /><a href={telHref(contact.customerServicePhone)}>{contact.customerServicePhone}</a></p>
              ) : null}
              {contact.customerServiceEmail ? (
                <p className="auth-help-line"><Icon name="mail" /><a href={`mailto:${contact.customerServiceEmail}`}>{contact.customerServiceEmail}</a></p>
              ) : null}
            </div>
          </aside>
        </div>
      </section>
    </SiteFrame>
  );
}

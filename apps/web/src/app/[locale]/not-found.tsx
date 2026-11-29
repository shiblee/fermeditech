import { headers } from "next/headers";
import { getPage, getSite } from "@/lib/server-api";
import { tr } from "@/lib/format";
import { SiteFrame } from "@/components/site/SiteFrame";
import { Icon } from "@/components/Icon";

/** 404 inside a language. If the page exists in another language, link to it (never show it under this language). */
export default async function LocaleNotFound() {
  const pathname = (await headers()).get("x-pathname") ?? "/nl";
  const [, locale = "nl", ...rest] = pathname.split("/");
  const site = await getSite(locale);
  if (!site) return null;
  const t = tr(site.strings);
  const { availableIn } = await getPage(locale, rest.join("/"));
  const homePath = site.systemPaths.home ?? `/${locale}`;

  return (
    <SiteFrame site={site} alternates={[]}>
      <div className="container notice-page">
        <span className="icon-circle"><Icon name="search" /></span>
        <h1>{t("page.notFoundTitle")}</h1>
        <p>{t("page.notFoundText")}</p>
        {availableIn.length ? (
          <>
            <p>{t("page.availableIn")}</p>
            <ul style={{ listStyle: "none", padding: 0 }}>
              {availableIn.map((a) => (
                <li key={a.path}>
                  <a href={a.path} hrefLang={a.locale} lang={a.locale}>
                    {a.title} ({site.languages.find((l) => l.code === a.locale)?.name ?? a.locale})
                  </a>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <div className="actions">
          <a className="btn btn-primary" href={homePath}>{t("page.backHome")}</a>
        </div>
      </div>
    </SiteFrame>
  );
}

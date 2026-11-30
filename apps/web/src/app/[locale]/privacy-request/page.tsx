// Confirmation link from the privacy request e-mail.
import { notFound } from "next/navigation";
import { getSite } from "@/lib/server-api";
import { tr } from "@/lib/format";
import { SiteFrame } from "@/components/site/SiteFrame";
import { PrivacyVerify } from "@/components/sections/PrivacyVerify";

export const metadata = { robots: { index: false, follow: false } };

export default async function PrivacyRequestVerify({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const site = await getSite(locale);
  if (!site) notFound();
  const t = tr(site.strings);
  return (
    <SiteFrame site={site} alternates={site.languages.map((l) => ({ locale: l.code, path: `/${l.code}/privacy-request` }))}>
      <section className="section-tight"><div className="container" style={{ maxWidth: 720 }}>
        <PrivacyVerify labels={{ verifying: t("priv.verifying"), verified: t("priv.verified"), invalid: t("priv.invalid") }} />
      </div></section>
    </SiteFrame>
  );
}

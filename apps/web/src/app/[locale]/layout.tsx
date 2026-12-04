import { DOM_GUARD_SCRIPT } from "@/lib/dom-guard";
import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { contrastRatio, darkenToContrast } from "@fermeditech/shared";
import { PREPAINT_SCRIPT } from "@/lib/consent";
import { getSite, isStaffPreview, siteUrl } from "@/lib/server-api";
import { ComingSoon } from "@/components/site/ComingSoon";
import "@/styles/site.css";

// Self-hosted at build time by next/font: no request to Google from the visitor's browser (GDPR).
const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-jakarta", display: "swap", weight: ["600", "700", "800"] });

export const viewport: Viewport = { themeColor: "#0A2A3F", width: "device-width", initialScale: 1 };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const site = await getSite(locale);
  if (!site) return {};
  const name = site.settings.company.name;
  const comingSoon = site.settings.features.comingSoon && !(await isStaffPreview());
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: name, template: `%s` },
    description: site.settings.texts.description,
    applicationName: name,
    ...(comingSoon ? { robots: { index: false, follow: false } } : {}),
    ...(site.settings.company.faviconUrl ? { icons: { icon: site.settings.company.faviconUrl } } : {}),
  };
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const site = await getSite(locale);
  if (!site) notFound();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const { primary, navy, tech, techText, accent, light } = site.settings.branding;
  const darker = (c: string) => darkenToContrast(c, "#FFFFFF", Math.min(21, contrastRatio(c, "#FFFFFF") * 1.35));
  const themeCss = `:root{--color-primary:${primary};--color-primary-hover:${darker(primary)};--color-navy:${navy};--color-tech:${tech};--color-tech-text:${techText};--color-accent:${accent};--color-accent-hover:${darker(accent)};--color-light:${light};}`;
  const showComingSoon = site.settings.features.comingSoon && !(await isStaffPreview());

  return (
    <html lang={site.languages.find((l) => l.code === locale)?.locale ?? locale} className={`${inter.variable} ${jakarta.variable}`} suppressHydrationWarning>
      <head>
        <style nonce={nonce} dangerouslySetInnerHTML={{ __html: themeCss }} />
        {/* nosemgrep: react-dangerouslysetinnerhtml -- fixed script from lib/consent */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: DOM_GUARD_SCRIPT }} />
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: PREPAINT_SCRIPT }} />
      </head>
      <body>{showComingSoon ? <ComingSoon site={site} /> : children}</body>
    </html>
  );
}

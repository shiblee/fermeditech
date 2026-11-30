import { prisma } from "../../core/db.js";
import { techTextColor, tint, DEFAULT_BRAND } from "@fermeditech/shared";
import { PUBLIC_KEYS, TEXTS_SCHEMA } from "./schema.js";

export async function getSettingsMap(keys?: readonly string[]) {
  const rows = await prisma.setting.findMany({ where: keys ? { key: { in: [...keys] } } : undefined });
  return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, any>;
}

export async function getTexts(locale: string, fallbackLocale: string) {
  const rows = await prisma.settingTranslation.findMany({
    where: { settingKey: "general.texts", locale: { in: [locale, fallbackLocale] } },
  });
  const own = rows.find((r) => r.locale === locale)?.value as Record<string, string> | undefined;
  const fallback = rows.find((r) => r.locale === fallbackLocale)?.value as Record<string, string> | undefined;
  const empty = Object.fromEntries(Object.keys(TEXTS_SCHEMA.shape).map((k) => [k, ""]));
  return { ...empty, ...fallback, ...own } as Record<keyof typeof TEXTS_SCHEMA.shape, string>;
}

export async function getPublicSettings(locale: string, defaultLocale: string) {
  const map = await getSettingsMap(PUBLIC_KEYS);
  const colors = { ...DEFAULT_BRAND, ...(map["branding.colors"] ?? {}) };
  return {
    company: map["general.company"],
    address: map["general.address"],
    location: map["general.location"] ?? null,
    display: { partners: map["display.partners"] ?? { sitewide: true } },
    contact: map["business.contact"],
    social: map["social"],
    features: map["features"],
    branding: { ...colors, techText: techTextColor(colors.tech), light: tint(colors.tech, 0.9) },
    texts: await getTexts(locale, defaultLocale),
  };
}

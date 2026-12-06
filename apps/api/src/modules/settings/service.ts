import { prisma } from "../../core/db.js";
import { COMPANY, techTextColor, tint, DEFAULT_BRAND } from "@fermeditech/shared";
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
  // The brand colours are fixed (DEFAULT_BRAND); they are not an admin setting.
  const colors = DEFAULT_BRAND;
  return {
    company: { name: COMPANY.name, legalName: COMPANY.legalName, kvkNumber: COMPANY.kvkNumber, vatNumber: COMPANY.vatNumber },
    address: COMPANY.address,
    location: COMPANY.location,
    contact: map["business.contact"],
    features: map["features"],
    branding: { ...colors, techText: techTextColor(colors.tech), light: tint(colors.tech, 0.9) },
    texts: await getTexts(locale, defaultLocale),
  };
}

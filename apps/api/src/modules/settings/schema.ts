import { z } from "zod";
import { checkBrandContrast, isHexColor } from "@fermeditech/shared";

const optionalUrl = z.union([z.literal(""), z.url().refine((u) => u.startsWith("https://"), "Must start with https://")]);
const phone = z.string().trim().max(40).regex(/^[+0-9 ()-]*$/, "Use digits, spaces, +, - and brackets only");
const email = z.union([z.literal(""), z.email()]);

export const SETTING_SCHEMAS = {
  "general.company": z.object({
    name: z.string().trim().min(1).max(120),
    legalName: z.string().trim().max(160),
    kvkNumber: z.string().trim().max(20),
    vatNumber: z.string().trim().max(20),
    websiteUrl: optionalUrl,
    timezone: z.string().trim().min(1).max(60),
    currency: z.literal("EUR"),
    logoUrl: z.string().max(500),
    faviconUrl: z.string().max(500),
  }),
  "general.address": z.object({
    street: z.string().trim().max(160),
    postalCode: z.string().trim().max(12),
    city: z.string().trim().max(80),
    country: z.string().trim().length(2),
  }),
  "business.contact": z.object({
    customerServicePhone: phone,
    customerServiceEmail: email,
    emergencyPhone: phone,
    holidayPhone: phone,
    holidayEmail: email,
    privacyEmail: email,
  }),
  "branding.colors": z
    .object({ primary: z.string(), navy: z.string(), tech: z.string(), accent: z.string() })
    .refine((c) => [c.primary, c.navy, c.tech, c.accent].every(isHexColor), "Colours must be 6-digit hex values like #1E7395")
    .superRefine((c, ctx) => {
      if (![c.primary, c.navy, c.tech, c.accent].every(isHexColor)) return;
      for (const issue of checkBrandContrast(c)) {
        ctx.addIssue({
          code: "custom",
          message: `${issue.pairing}: contrast ${issue.ratio}:1 is below ${issue.required}:1. Try ${issue.suggestion}.`,
        });
      }
    }),
  features: z.object({
    comingSoon: z.boolean(),
    customerRegistration: z.boolean(),
    deviceRegistration: z.boolean(),
    rentalInquiries: z.boolean(),
    holidayDelivery: z.boolean(),
    trainingBookings: z.boolean(),
    blog: z.boolean(),
    onlinePayments: z.boolean(),
    aiAssistance: z.boolean(),
    newsletter: z.boolean(),
    analytics: z.boolean(),
  }),
  "business.quotations": z.object({
    /** Days a quotation stays valid (open question Q8 — confirm with the client). */
    validityDays: z.number().int().min(1).max(365),
    /** VAT rates offered on quotation lines, in basis points (2100 = 21 %). Confirm medical-aid rates with the accountant (D4). */
    vatRates: z.array(z.object({ label: z.string().trim().min(1).max(40), bp: z.number().int().min(0).max(10_000) })).min(1).max(8),
    defaultVatBp: z.number().int().min(0).max(10_000),
    termsNl: z.string().trim().max(2000),
    termsEn: z.string().trim().max(2000),
  }),
  "general.location": z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    zoom: z.number().int().min(3).max(19),
  }),
  "display.partners": z.object({
    /** Show the partner logo strip above the footer on every page that has no partner section of its own. */
    sitewide: z.boolean(),
  }),
  social: z.object({
    facebook: optionalUrl,
    twitter: optionalUrl,
    youtube: optionalUrl,
    linkedin: optionalUrl,
    instagram: optionalUrl,
  }),
} as const;

/** Per-locale text settings (stored in setting_translations under key "general.texts"). */
export const TEXTS_SCHEMA = z.object({
  tagline: z.string().trim().max(160),
  description: z.string().trim().max(600),
  openingHours: z.string().trim().max(200),
  footerNote: z.string().trim().max(300),
  comingSoonTitle: z.string().trim().max(120),
  comingSoonText: z.string().trim().max(400),
  emergencyMedicalNotice: z.string().trim().min(1).max(400),
});

export type SettingKey = keyof typeof SETTING_SCHEMAS;
export const SETTING_KEYS = Object.keys(SETTING_SCHEMAS) as SettingKey[];

/** Settings that may be sent to anonymous visitors. */
export const PUBLIC_KEYS: SettingKey[] = ["general.company", "general.address", "general.location", "business.contact", "branding.colors", "features", "social", "display.partners"];

/** Who may edit which group (docs/04 note 4): security-relevant groups need settings.manage. */
export const NEEDS_MANAGE: SettingKey[] = ["features"];

import { z } from "zod";

const phone = z.string().trim().max(40).regex(/^[+0-9 ()-]*$/, "Use digits, spaces, +, - and brackets only");
const email = z.union([z.literal(""), z.email()]);

export const SETTING_SCHEMAS = {
  "business.contact": z.object({
    customerServicePhone: phone,
    customerServiceEmail: email,
    emergencyPhone: phone,
    holidayPhone: phone,
    holidayEmail: email,
    privacyEmail: email,
  }),
  features: z.object({
    comingSoon: z.boolean(),
    holidayDelivery: z.boolean(),
    onlinePayments: z.boolean(),
    aiAssistance: z.boolean(),
    newsletter: z.boolean(),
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
export const PUBLIC_KEYS: SettingKey[] = ["business.contact", "features"];

/** Who may edit which group (docs/04 note 4): security-relevant groups need settings.manage. */
export const NEEDS_MANAGE: SettingKey[] = ["features"];

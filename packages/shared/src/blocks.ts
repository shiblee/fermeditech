// Predefined page-builder sections (spec §7.8, §20). Every section's `data` is
// validated with these schemas on the API before saving. Rich text is sanitized
// separately on the server.
import { z } from "zod";

export const ICONS = [
  "wrench", "alert", "cart", "plane", "clipboard", "book", "shield", "users", "clock",
  "truck", "award", "headset", "globe", "phone", "mail", "check", "graduation", "lightbulb",
] as const;

const safeHref = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v.startsWith("/") || /^https:\/\//.test(v) || /^(tel|mailto):/.test(v), {
    message: "Link must be a site path (/...), an https:// URL, tel: or mailto:",
  });

const cta = z.object({ label: z.string().trim().min(1).max(60), href: safeHref });
const text = (max: number) => z.string().trim().max(max);
const imageRef = z
  .object({ url: z.string().max(500), alt: z.string().max(200).default("") })
  .nullable()
  .default(null);

export const blockSchemas = {
  hero: z.object({
    slides: z
      .array(
        z.object({
          eyebrow: text(80).default(""),
          title: text(140).min(1),
          text: text(400).default(""),
          image: imageRef,
          mobileImage: imageRef,
          primaryCta: cta.nullable().default(null),
          secondaryCta: cta.nullable().default(null),
          isVisible: z.boolean().default(true),
        }),
      )
      .min(1)
      .max(6),
  }),
  quickLinks: z.object({
    title: text(120).default(""),
    items: z
      .array(z.object({ icon: z.enum(ICONS), title: text(60).min(1), text: text(160).default(""), href: safeHref }))
      .min(1)
      .max(8),
  }),
  richText: z.object({ title: text(160).default(""), html: z.string().max(100_000) }),
  serviceCards: z.object({
    title: text(120).default(""),
    intro: text(400).default(""),
    items: z
      .array(z.object({ icon: z.enum(ICONS), title: text(80).min(1), text: text(300).default(""), href: safeHref, image: imageRef }))
      .min(1)
      .max(12),
  }),
  trust: z.object({
    title: text(120).default(""),
    items: z.array(z.object({ icon: z.enum(ICONS), title: text(80).min(1), text: text(240).default("") })).min(1).max(8),
  }),
  cta: z.object({
    title: text(140).min(1),
    text: text(400).default(""),
    primary: cta,
    secondary: cta.nullable().default(null),
    tone: z.enum(["light", "primary", "navy"]).default("primary"),
  }),
  faq: z.object({
    title: text(120).default(""),
    items: z.array(z.object({ question: text(240).min(1), answer: text(2000).min(1) })).min(1).max(30),
  }),
  contactInfo: z.object({ title: text(120).default(""), showEmergency: z.boolean().default(true), showHours: z.boolean().default(true) }),
  emergency: z.object({ title: text(140).min(1), text: text(600).default(""), medicalNotice: text(600).min(1) }),
  featuredProducts: z.object({
    title: text(120).default(""),
    intro: text(400).default(""),
    productIds: z.array(z.uuid()).max(12).default([]), // empty = products marked "featured"
    limit: z.number().int().min(1).max(12).default(6),
    showAllLink: z.boolean().default(true),
  }),
  supportedEquipment: z.object({ title: text(120).default(""), intro: text(600).default("") }),
  contactForm: z.object({
    title: text(120).default(""),
    intro: text(600).default(""),
    inquiryType: z.enum(["CONTACT", "PRODUCT_INFO", "SALES_QUOTE", "RENTAL", "MAINTENANCE", "TRAINING", "CONSULTATION"]).default("CONTACT"),
  }),
  serviceRequestForm: z.object({
    title: text(120).default(""),
    intro: text(600).default(""),
    defaultType: z.enum(["MAINTENANCE", "REPAIR", "BREAKDOWN", "INSTALLATION", "INSPECTION"]).default("MAINTENANCE"),
    showTypeChoice: z.boolean().default(true),
  }),
  holidayRequestForm: z.object({ title: text(120).default(""), intro: text(600).default("") }),
  trainingCatalogue: z.object({ title: text(120).default(""), intro: text(600).default("") }),
  privacyRequestForm: z.object({ title: text(120).default(""), intro: text(600).default("") }),
  map: z.object({ title: text(120).default(""), intro: text(400).default(""), showAddress: z.boolean().default(true) }),
  partners: z.object({
    title: text(120).default(""),
    intro: text(400).default(""),
    style: z.enum(["marquee", "grid"]).default("marquee"),
  }),
} as const;

export type BlockType = keyof typeof blockSchemas;
export const BLOCK_TYPES = Object.keys(blockSchemas) as BlockType[];
export type BlockData<T extends BlockType> = z.infer<(typeof blockSchemas)[T]>;

export const BLOCK_LABELS: Record<BlockType, string> = {
  hero: "Hero / slides",
  quickLinks: "Quick service links",
  richText: "Rich text",
  serviceCards: "Service cards",
  trust: "Why choose us (trust points)",
  cta: "Call to action",
  faq: "FAQ",
  contactInfo: "Contact information",
  emergency: "Emergency (24/7) notice",
  featuredProducts: "Featured products",
  supportedEquipment: "Supported equipment (repair)",
  contactForm: "Inquiry form",
  serviceRequestForm: "Service / breakdown request form",
  holidayRequestForm: "Holiday oxygen request (5 steps)",
  trainingCatalogue: "Training courses, dates and booking",
  privacyRequestForm: "Privacy request form (GDPR rights)",
  map: "Location map",
  partners: "Partner logos",
};

export function parseBlock(type: string, data: unknown) {
  if (!(type in blockSchemas)) {
    return { success: false as const, error: `Unknown section type "${type}"` };
  }
  const result = blockSchemas[type as BlockType].safeParse(data);
  return result.success
    ? { success: true as const, data: result.data }
    : { success: false as const, error: result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
}

/** Minimal valid data for a new section of the given type (used by the admin "add section"). */
export const BLOCK_DEFAULTS: Record<BlockType, unknown> = {
  hero: { slides: [{ eyebrow: "", title: "New slide", text: "", image: null, mobileImage: null, primaryCta: null, secondaryCta: null, isVisible: true }] },
  quickLinks: { title: "", items: [{ icon: "wrench", title: "Link", text: "", href: "/" }] },
  richText: { title: "", html: "<p></p>" },
  serviceCards: { title: "", intro: "", items: [{ icon: "wrench", title: "Service", text: "", href: "/", image: null }] },
  trust: { title: "", items: [{ icon: "shield", title: "Point", text: "" }] },
  cta: { title: "Title", text: "", primary: { label: "Contact", href: "/" }, secondary: null, tone: "primary" },
  faq: { title: "", items: [{ question: "Question", answer: "Answer" }] },
  contactInfo: { title: "", showEmergency: true, showHours: true },
  emergency: { title: "24/7", text: "", medicalNotice: "In a medical emergency call 112." },
  featuredProducts: { title: "", intro: "", productIds: [], limit: 6, showAllLink: true },
  supportedEquipment: { title: "", intro: "" },
  contactForm: { title: "", intro: "", inquiryType: "CONTACT" },
  serviceRequestForm: { title: "", intro: "", defaultType: "MAINTENANCE", showTypeChoice: true },
  holidayRequestForm: { title: "", intro: "" },
  trainingCatalogue: { title: "", intro: "" },
  privacyRequestForm: { title: "", intro: "" },
  map: { title: "", intro: "", showAddress: true },
  partners: { title: "", intro: "", style: "marquee" },
};

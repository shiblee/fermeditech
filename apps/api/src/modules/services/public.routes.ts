// Public service request form (spec §10–11): no account needed. Same spam protection as the inquiry form.
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah } from "../../core/errors.js";
import { enabledLocales } from "../languages/service.js";
import { createServiceRequest, notifyReceived, SERVICE_TYPES } from "./service.js";

export const publicServiceRouter = Router();

const MIN_FILL_MS = 3000;
const limiter = rateLimit({ windowMs: 10 * 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please call us instead." } } });
const text = (max: number) => z.string().trim().max(max).default("");
const phone = z.string().trim().max(40).regex(/^[+0-9 ()-]*$/, "Enter a valid phone number");

const schema = z.object({
  type: z.enum(SERVICE_TYPES),
  firstName: z.string().trim().min(1, "Enter your first name").max(80),
  lastName: z.string().trim().min(1, "Enter your last name").max(80),
  email: z.email("Enter a valid e-mail address").max(200),
  phone: phone.min(6, "Enter a phone number so the technician can reach you"),
  organization: text(160),
  street: z.string().trim().min(1, "Enter the address where the device is").max(160),
  postalCode: z.string().trim().min(4, "Enter the postal code").max(12),
  city: z.string().trim().min(1, "Enter the city").max(80),
  manufacturerName: text(120),
  modelName: text(160),
  serialNumber: text(80),
  issueDescription: z.string().trim().min(5, "Describe the problem or the work needed").max(3000),
  preferredDate: z.union([z.literal(""), z.iso.date()]).default(""),
  locale: z.string().max(10),
  privacyAck: z.literal(true, { message: "Please confirm that you have read the privacy statement" }),
  website: z.string().max(500).optional().default(""),
  startedAt: z.number().int(),
});

publicServiceRouter.post(
  "/",
  limiter,
  ah(async (req, res) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw parsed.error;
    const b = parsed.data;
    if (b.website || Date.now() - b.startedAt < MIN_FILL_MS) {
      res.status(201).json({ reference: null });
      return;
    }
    if (b.preferredDate && new Date(b.preferredDate) < new Date(new Date().toISOString().slice(0, 10))) {
      throw new z.ZodError([{ code: "custom", path: ["preferredDate"], message: "Choose a date in the future", input: b.preferredDate }]);
    }
    const locale = (await enabledLocales()).includes(b.locale) ? b.locale : "nl";
    const email = b.email.toLowerCase();
    const name = `${b.firstName} ${b.lastName}`;
    const sr = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.upsert({
        where: { email },
        create: { email, name, phone: b.phone, street: b.street, postalCode: b.postalCode, city: b.city, country: "NL", preferredLocale: locale },
        update: { phone: b.phone, preferredLocale: locale },
      });
      return createServiceRequest(tx, {
        type: b.type, customerId: customer.id, deviceId: null,
        manufacturerName: b.manufacturerName || null, modelName: b.modelName || null, serialNumber: b.serialNumber || null,
        issueDescription: b.issueDescription,
        serviceLocation: { name, organization: b.organization, street: b.street, postalCode: b.postalCode, city: b.city, phone: b.phone },
        preferredDate: b.type === "BREAKDOWN" || !b.preferredDate ? null : new Date(b.preferredDate),
        locale, actorId: null, source: "website",
      });
    });
    await prisma.consentRecord.create({ data: { subjectKey: sr.customerId, purpose: "NECESSARY", granted: true, policyVersion: "service-form" } });
    await notifyReceived(sr);
    res.status(201).json({ reference: sr.reference });
  }),
);

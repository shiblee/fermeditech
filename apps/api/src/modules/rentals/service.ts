// Rentals (spec §12): booking periods, unit availability, reservations and customer messages.
// A period is stored as [start date 00:00 UTC, day after end date 00:00 UTC) — end exclusive —
// so back-to-back bookings (return on the 10th, next starts on the 11th) never overlap.
import { prisma, type Tx } from "../../core/db.js";
import { env } from "../../core/env.js";
import { queueEmail } from "../../core/mail.js";

const DAY = 86_400_000;
export const toRange = (from: string, to: string) => ({ startsAt: new Date(`${from}T00:00:00Z`), endsAt: new Date(new Date(`${to}T00:00:00Z`).getTime() + DAY) });
export const lastDay = (endsAt: Date) => new Date(endsAt.getTime() - DAY);
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Units that can be rented: rental stock in a usable condition. */
const RENTABLE = { purpose: "RENTAL", condition: { in: ["AVAILABLE", "RESERVED", "RENTED"] as ("AVAILABLE" | "RESERVED" | "RENTED")[] } };

/** Rental units of a product that are free for the whole period (optionally ignoring one booking's own reservations). */
export async function freeUnits(db: Tx | typeof prisma, productId: string, startsAt: Date, endsAt: Date, ignoreSourceId?: string) {
  return db.inventoryUnit.findMany({
    where: {
      productId, ...RENTABLE,
      reservations: { none: { releasedAt: null, startsAt: { lt: endsAt }, endsAt: { gt: startsAt }, ...(ignoreSourceId ? { NOT: { sourceId: ignoreSourceId } } : {}) } },
    },
    include: { warehouse: { select: { name: true } } },
    orderBy: { serialNumber: "asc" },
  });
}

export async function availableCount(productId: string, startsAt: Date, endsAt: Date) {
  return (await freeUnits(prisma, productId, startsAt, endsAt)).length;
}

export const RENTAL_STATUS: Record<string, { nl: string; en: string }> = {
  REQUESTED: { nl: "Aanvraag ontvangen", en: "Request received" },
  QUOTED: { nl: "Offerte verstuurd", en: "Quotation sent" },
  CONFIRMED: { nl: "Bevestigd", en: "Confirmed" },
  OUT: { nl: "Bij u in gebruik", en: "With you" },
  EXTENDED: { nl: "Verlengd", en: "Extended" },
  RETURNED: { nl: "Retour ontvangen", en: "Returned" },
  INSPECTED: { nl: "Gecontroleerd", en: "Inspected" },
  DAMAGE_REPORTED: { nl: "Schade geconstateerd", en: "Damage found" },
  CLOSED: { nl: "Afgerond", en: "Completed" },
  CANCELLED: { nl: "Geannuleerd", en: "Cancelled" },
};

export const rentalUrl = (id: string) => `${env.WEB_ORIGIN}/portal/rentals/${id}`;

async function contact(customerId: string) {
  const c = await prisma.customer.findUniqueOrThrow({ where: { id: customerId }, include: { user: { select: { id: true, firstName: true, locale: true, isActive: true, emailVerifiedAt: true } } } });
  return { email: c.email, firstName: c.user?.firstName ?? c.name.split(" ")[0] ?? c.name, locale: c.user?.locale ?? c.preferredLocale, userId: c.user?.isActive && c.user.emailVerifiedAt ? c.user.id : null };
}

const fmt = (d: Date, lang: string) => d.toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function notifyRental(b: { id: string; reference: string; customerId: string; startsAt: Date; endsAt: Date }, template: "rental.received" | "rental.update", status: string, note: string, key: string) {
  const c = await contact(b.customerId);
  const lang = c.locale === "en" ? "en" : "nl";
  if (c.userId && template === "rental.update") await prisma.notification.create({ data: { userId: c.userId, kind: "rental.update", payload: { rentalId: b.id, reference: b.reference, status, note } } });
  await queueEmail({
    to: c.email, templateKey: template, locale: lang, relatedType: "rental", relatedId: b.id, idempotencyKey: key,
    vars: {
      firstName: c.firstName, reference: b.reference, period: `${fmt(b.startsAt, lang)} – ${fmt(lastDay(b.endsAt), lang)}`,
      statusLabel: (RENTAL_STATUS[status] ?? { nl: status, en: status })[lang], note, actionUrl: c.userId ? rentalUrl(b.id) : "",
    },
  });
}

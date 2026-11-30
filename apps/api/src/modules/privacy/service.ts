// Data subject rights (spec §32, GDPR art. 15–20): export and anonymisation of a customer's data.
import argon2 from "argon2";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../core/db.js";
import { randomToken } from "../../core/crypto.js";
import { putObject } from "../../core/storage.js";

/** Everything held about a customer, in a portable, readable JSON structure (art. 15 and 20). */
export async function buildExport(customerId: string) {
  const c = await prisma.customer.findUniqueOrThrow({
    where: { id: customerId },
    include: {
      user: { select: { id: true, email: true, firstName: true, lastName: true, phone: true, locale: true, emailVerifiedAt: true, lastLoginAt: true, marketingOptIn: true, createdAt: true, memberships: { select: { role: true, organization: { select: { name: true } } } } } },
      organization: { select: { name: true } },
      inquiries: { include: { notes: { select: { kind: true, body: true, createdAt: true } } } },
      devices: { include: { statusHistory: { select: { field: true, toValue: true, note: true, createdAt: true } } } },
      serviceRequests: { include: { statusHistory: { where: { isInternal: false }, select: { toStatus: true, note: true, createdAt: true } }, appointments: { select: { startsAt: true, endsAt: true, status: true } } } },
      quotations: { include: { items: { select: { description: true, quantity: true, unitPriceCents: true, vatRateBp: true, discountBp: true } } } },
      rentalBookings: { include: { items: { select: { productId: true } } } },
      holidayRequests: { include: { schedules: true, documents: { select: { kind: true, createdAt: true } } } },
      trainingBookings: { include: { participants: { select: { name: true, role: true, attendedAt: true, passedAt: true, certificate: { select: { number: true, issuedAt: true, validUntil: true } } } } } },
    },
  });
  const userId = c.user?.id;
  const [notifications, consents, emails] = await Promise.all([
    userId ? prisma.notification.findMany({ where: { userId }, select: { kind: true, payload: true, createdAt: true, readAt: true } }) : [],
    prisma.consentRecord.findMany({ where: { subjectKey: { in: [userId, c.id].filter(Boolean) as string[] } }, select: { purpose: true, granted: true, policyVersion: true, createdAt: true } }),
    prisma.emailLog.findMany({ where: { recipient: c.email }, select: { templateKey: true, subject: true, status: true, sentAt: true, createdAt: true } }),
  ]);
  const strip = <T extends Record<string, unknown>>(o: T, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
  return {
    exportedAt: new Date().toISOString(),
    controller: "Fermeditech B.V.",
    note: "Copy of the personal data Fermeditech holds about you (GDPR art. 15 and 20).",
    customer: strip(c, ["inquiries", "devices", "serviceRequests", "quotations", "rentalBookings", "holidayRequests", "trainingBookings", "notes", "userId", "organizationId"]),
    account: c.user ? strip(c.user, ["id"]) : null,
    inquiries: c.inquiries.map((i) => strip(i, ["customerId", "assignedTo", "archivedAt"])),
    devices: c.devices.map((d) => strip(d, ["customerId", "qrToken", "serialNormalized", "assignedTechnicianId"])),
    serviceRequests: c.serviceRequests.map((s) => strip(s, ["customerId", "qualityApprovedBy"])),
    quotations: c.quotations.map((q) => strip(q, ["customerId", "publicToken", "internalNote", "createdBy", "approvedBy", "pdfKey", "pdfMediaId"])),
    rentals: c.rentalBookings.map((r) => strip(r, ["customerId", "internalNotes"])),
    holidayRequests: c.holidayRequests.map((h) => strip(h, ["customerId", "internalNotes"])),
    training: c.trainingBookings.map((t) => strip(t, ["customerId"])),
    notifications, consents, emails,
  };
}

export async function storeExport(customerId: string, reference: string) {
  const data = await buildExport(customerId);
  const key = `privacy-export-${reference}-${randomToken(8)}.json`;
  await putObject("PRIVATE", key, Buffer.from(JSON.stringify(data, null, 2)));
  return key;
}

/**
 * Erasure (art. 17). Personal data is removed or replaced. Records the law requires us to keep stay,
 * without identifying the person: quotations (accounting, 7 years) and device service history
 * (medical device traceability). The account is closed.
 */
export async function anonymiseCustomer(customerId: string) {
  const c = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
  if (c.anonymizedAt) return { alreadyAnonymised: true };
  const placeholder = `anonymised-${c.id}@invalid.local`;
  const summary = await prisma.$transaction(async (tx) => {
    const inquiries = await tx.inquiry.updateMany({ where: { customerId }, data: { message: "[removed on request]", payload: Prisma.DbNull, subject: "[removed]" } });
    await tx.inquiryNote.updateMany({ where: { inquiry: { customerId } }, data: { body: "[removed on request]" } });
    const service = await tx.serviceRequest.updateMany({ where: { customerId }, data: { serviceLocation: Prisma.DbNull } });
    const holiday = await tx.holidayRequest.updateMany({ where: { customerId }, data: { destinationAddress: {}, notes: null, existingDevice: null, internalNotes: null, equipment: { items: [], flowRate: "" } } });
    const rentals = await tx.rentalBooking.updateMany({ where: { customerId }, data: { deliveryAddress: Prisma.DbNull, customerNotes: null } });
    await tx.trainingBooking.updateMany({ where: { customerId }, data: { notes: null } });
    if (c.userId) {
      await tx.session.deleteMany({ where: { userId: c.userId } });
      await tx.authToken.deleteMany({ where: { userId: c.userId } });
      await tx.notification.deleteMany({ where: { userId: c.userId } });
      await tx.organizationUser.deleteMany({ where: { userId: c.userId } });
      await tx.user.update({
        where: { id: c.userId },
        data: { email: `user-${placeholder}`, firstName: "Anonymised", lastName: "", phone: null, isActive: false, deletedAt: new Date(), mfaSecretEnc: null, marketingOptIn: false, passwordHash: await argon2.hash(randomToken()) },
      });
    }
    await tx.customer.update({
      where: { id: customerId },
      data: { name: "Anonymised customer", email: placeholder, phone: null, street: null, postalCode: null, city: null, notes: null, anonymizedAt: new Date() },
    });
    await tx.emailLog.updateMany({ where: { recipient: c.email }, data: { recipient: placeholder, payload: Prisma.DbNull } });
    return { inquiries: inquiries.count, serviceRequests: service.count, holidayRequests: holiday.count, rentals: rentals.count };
  });
  return { alreadyAnonymised: false, ...summary };
}

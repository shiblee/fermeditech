// Our manufacturers are our partners (D50): their logos fill the website's partner logo strip, and each
// manufacturer can have one sign-in account for the manufacturer area (/manufacturer), set up by an admin.
import { Router } from "express";
import argon2 from "argon2";
import { z } from "zod";
import { prisma, type Tx } from "../../core/db.js";
import { AppError, ah, badRequest, notFound } from "../../core/errors.js";
import { passwordPolicy } from "../auth/routes.js";
import { mediaUrls } from "./service.js";
import { describeEvent } from "../units/service.js";
import { uuidParam } from "../../core/http.js";

export const publicPartnerLogosRouter = Router();
export const manufacturerAreaRouter = Router();

type Media = Parameters<typeof mediaUrls>[0] & { id: string };
async function mediaById(ids: (string | null)[]) {
  const list = ids.filter((x): x is string => Boolean(x));
  return new Map<string, Media>((await prisma.media.findMany({ where: { id: { in: list }, deletedAt: null } })).map((m) => [m.id, m]));
}

/** Logo URLs per manufacturer id (only manufacturers whose logo file still exists). */
export async function logosFor(rows: { id: string; logoId: string | null }[], locale = "nl") {
  const media = await mediaById(rows.map((r) => r.logoId));
  return new Map(rows.flatMap((r) => {
    const m = r.logoId ? media.get(r.logoId) : undefined;
    return m ? [[r.id, mediaUrls(m, locale)] as const] : [];
  }));
}

/** The website's partner logo strip: active manufacturers with "show logo" on, alphabetically. */
publicPartnerLogosRouter.get(
  "/",
  ah(async (req, res) => {
    const locale = typeof req.query.locale === "string" ? req.query.locale : "nl";
    const rows = await prisma.manufacturer.findMany({ where: { showLogo: true, isActive: true, logoId: { not: null } }, orderBy: { name: "asc" } });
    const logos = await logosFor(rows, locale);
    res.set("Cache-Control", "public, max-age=30, stale-while-revalidate=120");
    res.json({
      items: rows.flatMap((m) => {
        const logo = logos.get(m.id);
        return logo ? [{ id: m.id, name: m.name, logo: { url: logo.url, small: logo.small, width: logo.width, height: logo.height } }] : [];
      }),
    });
  }),
);

export const assertLogo = async (logoId: string) => {
  const m = await prisma.media.findFirst({ where: { id: logoId, deletedAt: null, visibility: "PUBLIC", mimeType: { startsWith: "image/" } } });
  if (!m) throw badRequest("Upload an image as logo");
};

/** The sign-in fields on the admin manufacturer form. */
export const accountInput = {
  // A new account needs both; when editing, an empty password keeps the current one. No e-mail = no sign-in.
  loginEmail: z.union([z.literal(""), z.email("Enter a valid e-mail address").max(200)]).default(""),
  password: z.union([z.literal(""), passwordPolicy]).default(""),
  canSignIn: z.boolean().default(true),
};
type AccountInput = { loginEmail: string; password: string; canSignIn: boolean; name: string };

const fieldError = (path: string, message: string, status = 400, code = "VALIDATION_ERROR") => new AppError(status, code, message, [{ path, message }]);

/** Creates, updates or removes the manufacturer's sign-in account. Runs inside the manufacturer's transaction. */
export async function saveAccount(tx: Tx, manufacturerId: string, b: AccountInput) {
  const current = await tx.user.findUnique({ where: { manufacturerId } });
  const email = b.loginEmail.toLowerCase();
  if (!email) {
    if (b.password) throw fieldError("loginEmail", "Enter the e-mail address the manufacturer signs in with");
    if (current) await tx.user.delete({ where: { id: current.id } }); // sign-in removed: account and sessions go
    return;
  }
  const taken = await tx.user.findUnique({ where: { email }, select: { id: true } });
  if (taken && taken.id !== current?.id) throw fieldError("loginEmail", "This e-mail address is already in use", 409, "EMAIL_IN_USE");
  if (!current && !b.password) throw fieldError("password", "Set a password for the new sign-in account");
  const data = {
    email, name: b.name, isActive: b.canSignIn,
    ...(b.password ? { passwordHash: await argon2.hash(b.password), failedLoginCount: 0, lockedUntil: null } : {}),
  };
  if (!current) {
    await tx.user.create({ data: { ...data, passwordHash: data.passwordHash!, type: "MANUFACTURER", manufacturerId } });
    return;
  }
  await tx.user.update({ where: { id: current.id }, data });
  // A new password, a new address or a blocked account signs the manufacturer out everywhere.
  if (b.password || email !== current.email || !b.canSignIn) await tx.session.deleteMany({ where: { userId: current.id } });
}

/* ───── Manufacturer area (/api/manufacturer, signed-in manufacturers only) ───── */

manufacturerAreaRouter.get(
  "/me",
  ah(async (req, res) => {
    const m = await prisma.manufacturer.findUnique({ where: { id: req.auth!.user.manufacturerId! }, include: { _count: { select: { products: true } } } });
    if (!m) throw notFound("Manufacturer");
    const logo = (await logosFor([m])).get(m.id);
    res.json({
      manufacturer: { id: m.id, name: m.name, productCount: m._count.products, logo: logo ? { url: logo.url, small: logo.small } : null },
      email: req.auth!.user.email,
    });
  }),
);

/*
 * A manufacturer sees its own products and every unit of them: status, where the unit is (city only), dates and
 * the full history. Never the name, e-mail, phone or street of the person who has the unit, and never
 * Fermeditech's internal notes (note events, assignment notes). Another manufacturer's product or unit is a 404.
 */
const DAY = 86_400_000;
const nameOf = (t: { locale: string; name: string }[]) => t.find((x) => x.locale === "en")?.name ?? t.find((x) => x.locale === "nl")?.name ?? t[0]?.name ?? "";
const PUBLIC_EVENTS = { type: { not: "NOTE" as const } };
const eventView = (e: { id: string; type: string; createdAt: Date; data: unknown; unit?: { id: string; serialNumber: string } }) => ({
  id: e.id, type: e.type, at: e.createdAt, ...describeEvent(e.type, e.data, "en"), ...(e.unit ? { unit: { id: e.unit.id, serialNumber: e.unit.serialNumber } } : {}),
});
type AssignmentRow = { reference: string; assignedAt: Date; expectedReturnAt: Date | null; returnedAt: Date | null; returnCondition: string | null; contactCity: string | null };
const assignmentView = (a: AssignmentRow) => ({
  reference: a.reference, city: a.contactCity ?? "", assignedAt: a.assignedAt, expectedReturnAt: a.expectedReturnAt, returnedAt: a.returnedAt, returnCondition: a.returnCondition,
  days: Math.max(0, Math.round(((a.returnedAt ?? new Date()).getTime() - a.assignedAt.getTime()) / DAY)), // 0 until a future start date
  overdue: !a.returnedAt && !!a.expectedReturnAt && a.expectedReturnAt < new Date(),
});
const ASSIGNMENT_FIELDS = { reference: true, assignedAt: true, expectedReturnAt: true, returnedAt: true, returnCondition: true, contactCity: true } as const;

manufacturerAreaRouter.get(
  "/products",
  ah(async (req, res) => {
    const products = await prisma.product.findMany({
      where: { manufacturerId: req.auth!.user.manufacturerId! },
      include: { translations: { select: { locale: true, name: true } }, inventoryUnits: { select: { condition: true, assignments: { where: { returnedAt: null }, select: { expectedReturnAt: true } } } } },
    });
    const now = new Date();
    res.json({
      items: products.map((p) => {
        const units = p.inventoryUnits;
        const count = (c: string) => units.filter((u) => u.condition === c).length;
        return {
          id: p.id, name: nameOf(p.translations), modelNumber: p.modelNumber ?? "", isActive: p.isActive,
          units: units.length, available: count("AVAILABLE"), assigned: count("ASSIGNED"), inMaintenance: count("IN_MAINTENANCE") + count("DAMAGED"),
          overdue: units.filter((u) => u.assignments.some((a) => a.expectedReturnAt && a.expectedReturnAt < now)).length,
        };
      }).sort((a, b) => a.name.localeCompare(b.name)),
    });
  }),
);

manufacturerAreaRouter.get(
  "/products/:id",
  ah(async (req, res) => {
    const p = await prisma.product.findFirst({ where: { id: uuidParam(req), manufacturerId: req.auth!.user.manufacturerId! }, include: { translations: { select: { locale: true, name: true } } } });
    if (!p) throw notFound("Product");
    const [units, events] = await Promise.all([
      prisma.inventoryUnit.findMany({ where: { productId: p.id }, orderBy: { serialNumber: "asc" }, include: { assignments: { orderBy: { assignedAt: "desc" }, select: ASSIGNMENT_FIELDS } } }),
      prisma.unitEvent.findMany({ where: { unit: { productId: p.id }, ...PUBLIC_EVENTS }, orderBy: { createdAt: "desc" }, take: 100, include: { unit: { select: { id: true, serialNumber: true } } } }),
    ]);
    res.json({
      product: { id: p.id, name: nameOf(p.translations), modelNumber: p.modelNumber ?? "" },
      units: units.map((u) => {
        const open = u.assignments.find((a) => !a.returnedAt);
        return { id: u.id, serialNumber: u.serialNumber, condition: u.condition, purpose: u.purpose, since: u.createdAt, timesAssigned: u.assignments.length, current: open ? assignmentView(open) : null };
      }),
      events: events.map(eventView),
    });
  }),
);

manufacturerAreaRouter.get(
  "/units/:id",
  ah(async (req, res) => {
    const u = await prisma.inventoryUnit.findFirst({
      where: { id: uuidParam(req), product: { manufacturerId: req.auth!.user.manufacturerId! } },
      include: {
        product: { select: { id: true, modelNumber: true, translations: { select: { locale: true, name: true } } } },
        assignments: { orderBy: { assignedAt: "desc" }, select: ASSIGNMENT_FIELDS },
        events: { where: PUBLIC_EVENTS, orderBy: { createdAt: "desc" }, take: 300 },
      },
    });
    if (!u) throw notFound("Unit");
    const assignments = u.assignments.map(assignmentView);
    const daysAssigned = assignments.reduce((s, a) => s + a.days, 0);
    res.json({
      unit: { id: u.id, serialNumber: u.serialNumber, condition: u.condition, purpose: u.purpose, since: u.createdAt },
      product: { id: u.product.id, name: nameOf(u.product.translations), modelNumber: u.product.modelNumber ?? "" },
      stats: { assignments: assignments.length, daysAssigned, returns: assignments.filter((a) => a.returnedAt).length },
      current: assignments.find((a) => !a.returnedAt) ?? null,
      assignments,
      events: u.events.map(eventView),
    });
  }),
);

// Public QR scan page data (spec §17.5). The token is random and unguessable; the answer contains
// no customer, organization, location or contact data — only what a technician or carer needs.
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { prisma } from "../../core/db.js";
import { ah, notFound } from "../../core/errors.js";
import { getSettingsMap } from "../settings/service.js";

export const publicDevicesRouter = Router();

const limiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false });

publicDevicesRouter.get(
  "/:token",
  limiter,
  ah(async (req, res) => {
    const token = String(req.params.token);
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw notFound("Device");
    const d = await prisma.device.findUnique({ where: { qrToken: token } });
    if (!d || d.registrationStatus !== "APPROVED" || d.operationalStatus === "ARCHIVED") throw notFound("Device");
    const settings = await getSettingsMap(["business.contact", "general.company"]);
    res.set("Cache-Control", "no-store");
    res.set("X-Robots-Tag", "noindex");
    res.json({
      reference: d.reference,
      manufacturerName: d.manufacturerName,
      modelName: d.modelName,
      serialSuffix: d.serialNumber.slice(-4),
      operationalStatus: d.operationalStatus,
      maintenanceStatus: d.maintenanceStatus,
      lastMaintenanceAt: d.lastMaintenanceAt,
      nextMaintenanceAt: d.nextMaintenanceAt,
      company: settings["general.company"]?.name ?? "Fermeditech",
      contact: {
        customerServicePhone: settings["business.contact"]?.customerServicePhone ?? "",
        emergencyPhone: settings["business.contact"]?.emergencyPhone ?? "",
        customerServiceEmail: settings["business.contact"]?.customerServiceEmail ?? "",
      },
    });
  }),
);

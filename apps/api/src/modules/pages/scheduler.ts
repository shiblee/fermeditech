// Scheduled publication (spec §20): every minute, due SCHEDULED versions become PUBLISHED and the web
// cache is refreshed — also when a section's own show/hide time has passed. Idempotent.
import { prisma } from "../../core/db.js";
import { triggerRevalidate } from "../../core/revalidate.js";

let lastRun = new Date();

export async function publishScheduled(now = new Date()) {
  const due = { status: "SCHEDULED" as const, publishAt: { lte: now } };
  const pages = await prisma.pageTranslation.updateMany({ where: due, data: { status: "PUBLISHED" } });
  const sectionBoundary = await prisma.pageSection.count({ where: { OR: [{ publishAt: { gt: lastRun, lte: now } }, { unpublishAt: { gt: lastRun, lte: now } }] } });
  lastRun = now;
  const changed = pages.count + sectionBoundary;
  if (changed) triggerRevalidate();
  return { pages: pages.count, sectionBoundary };
}

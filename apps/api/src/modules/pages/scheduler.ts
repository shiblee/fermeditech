// Scheduled publication (spec §20): every minute, due SCHEDULED versions become PUBLISHED and the web
// cache is refreshed — also when a section's own show/hide time has passed. Idempotent.
import { prisma } from "../../core/db.js";
import { triggerRevalidate } from "../../core/revalidate.js";

let lastRun = new Date();

export async function publishScheduled(now = new Date()) {
  const due = { status: "SCHEDULED" as const, publishAt: { lte: now } };
  const [pages, posts, products] = await Promise.all([
    prisma.pageTranslation.updateMany({ where: due, data: { status: "PUBLISHED" } }),
    prisma.blogTranslation.updateMany({ where: due, data: { status: "PUBLISHED" } }),
    prisma.productTranslation.updateMany({ where: due, data: { status: "PUBLISHED" } }),
  ]);
  const sectionBoundary = await prisma.pageSection.count({ where: { OR: [{ publishAt: { gt: lastRun, lte: now } }, { unpublishAt: { gt: lastRun, lte: now } }] } });
  const announcementBoundary = await prisma.announcement.count({ where: { OR: [{ startsAt: { gt: lastRun, lte: now } }, { endsAt: { gt: lastRun, lte: now } }] } });
  lastRun = now;
  const changed = pages.count + posts.count + products.count + sectionBoundary + announcementBoundary;
  if (changed) triggerRevalidate();
  return { pages: pages.count, posts: posts.count, products: products.count, sectionBoundary, announcementBoundary };
}

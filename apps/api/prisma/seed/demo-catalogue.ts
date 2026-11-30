// Demo helper for local/staging review ONLY.
//   npm run demo:catalogue -- publish   → marks the seeded catalogue products verified and publishes NL + EN
//   npm run demo:catalogue -- reset     → back to draft + needs verification (decision D6)
// Every change is written to the audit log as a system action. Refuses to run in production.
import { prisma } from "../../src/core/db.js";

const mode = process.argv[2];
if (process.env.NODE_ENV === "production") {
  console.error("demo:catalogue is disabled in production. Products must be verified by a Product Manager.");
  process.exit(1);
}
if (mode !== "publish" && mode !== "reset") {
  console.error('Usage: npm run demo:catalogue -- publish | reset');
  process.exit(1);
}

const products = await prisma.product.findMany({ where: { deletedAt: null, isCatalogueListed: true }, include: { translations: true } });
const now = new Date();

for (const p of products) {
  await prisma.$transaction(async (tx) => {
    if (mode === "publish") {
      await tx.product.update({ where: { id: p.id }, data: { needsVerification: false } });
      await tx.productTranslation.updateMany({
        where: { productId: p.id, shortDescription: { not: null } },
        data: { status: "PUBLISHED", publishAt: now },
      });
    } else {
      await tx.product.update({ where: { id: p.id }, data: { needsVerification: true } });
      await tx.productTranslation.updateMany({ where: { productId: p.id }, data: { status: "DRAFT" } });
    }
    await tx.auditLog.create({
      data: { action: mode === "publish" ? "product.demo_publish" : "product.demo_reset", entityType: "product", entityId: p.id, changes: { note: "Local demo helper (not a real verification)" } },
    });
  });
}

// Repair-only models appear in the "supported equipment" list once verified.
await prisma.product.updateMany({ where: { deletedAt: null, isCatalogueListed: false }, data: { needsVerification: mode === "reset" } });

// Ask the website to drop its cached pages so the change is visible immediately.
if (process.env.REVALIDATE_SECRET) {
  await fetch(`${process.env.WEB_INTERNAL_URL ?? "http://127.0.0.1:3100"}/revalidate`, { method: "POST", headers: { "x-revalidate-secret": process.env.REVALIDATE_SECRET } }).catch(() => undefined);
}

console.log(mode === "publish"
  ? `Demo: ${products.length} catalogue products verified and published in NL + EN. Undo with: npm run demo:catalogue -- reset`
  : `Demo reset: ${products.length} products back to draft + needs verification.`);
await prisma.$disconnect();

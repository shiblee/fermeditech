// Run retention by hand: `npm run retention -- --dry-run` shows what is due; without the flag it applies it.
import { prisma } from "../core/db.js";
import { runRetention } from "../modules/retention/service.js";

const dryRun = process.argv.includes("--dry-run");
try {
  console.table(await runRetention({ dryRun, force: true }));
} finally {
  await prisma.$disconnect();
}

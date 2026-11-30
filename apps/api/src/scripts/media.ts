// Media maintenance for go-live.
//   npm run media -- sync-to-s3 [--dry-run]   Copy every file from STORAGE_DIR to the S3 buckets (run with STORAGE_DRIVER=s3).
//   npm run media -- variants [--dry-run]     Add missing WebP/AVIF variants (imported images, uploads from before AVIF).
// Both are safe to re-run: existing files are skipped.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { env } from "../core/env.js";
import { prisma } from "../core/db.js";
import { revalidateNow } from "../core/revalidate.js";
import { variantWidths } from "../modules/media/routes.js";
import { getObject, objectExists, putObject, storageDriver, type Visibility } from "../core/storage.js";

const [command] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const dryRun = process.argv.includes("--dry-run");

async function syncToS3() {
  if (storageDriver !== "s3") throw new Error("Set STORAGE_DRIVER=s3 and the S3_* variables first.");
  for (const [dir, v] of [["public", "PUBLIC"], ["private", "PRIVATE"]] as [string, Visibility][]) {
    const folder = path.resolve(env.STORAGE_DIR, dir);
    const files = await readdir(folder).catch(() => [] as string[]);
    let copied = 0, skipped = 0;
    for (const name of files) {
      if (name.startsWith(".")) continue;
      if (await objectExists(v, name)) { skipped++; continue; }
      if (!dryRun) await putObject(v, name, await readFile(path.join(folder, name)));
      copied++;
    }
    console.log(`${v.toLowerCase()}: ${copied} ${dryRun ? "to copy" : "copied"}, ${skipped} already present`);
  }
}

/** Adds missing WebP and AVIF variants (480/960/1600 px, never upscaled), e.g. for imported images. */
async function backfillVariants() {
  const images = await prisma.media.findMany({ where: { deletedAt: null, mimeType: { startsWith: "image/" }, NOT: { mimeType: "image/gif" } } });
  let done = 0;
  for (const m of images) {
    const variants = { ...((m.variants ?? {}) as Record<string, string>) };
    const widths = variantWidths(m.width).filter((w) => !variants[String(w)] || !variants[`avif-${w}`]);
    if (!widths.length) continue;
    done++;
    if (dryRun) continue;
    const original = await getObject(m.visibility, m.storageKey);
    if (!original) { console.warn(`missing original: ${m.storageKey}`); continue; }
    const base = m.storageKey.replace(/\.[a-z0-9]+$/, "");
    for (const w of widths) {
      const resized = sharp(original).rotate().resize({ width: w });
      for (const [name, key, encode] of [
        [String(w), `${base}-${w}.webp`, () => resized.clone().webp({ quality: 78 }).toBuffer()],
        [`avif-${w}`, `${base}-${w}.avif`, () => resized.clone().avif({ quality: 55, effort: 4 }).toBuffer()],
      ] as const) {
        if (variants[name]) continue;
        if (!(await objectExists(m.visibility, key))) await putObject(m.visibility, key, await encode());
        variants[name] = key;
      }
    }
    await prisma.media.update({ where: { id: m.id }, data: { variants } });
  }
  console.log(`${done} image(s) ${dryRun ? "need" : "given"} missing variants`);
  if (done && !dryRun) console.log((await revalidateNow()) ? "Website cache refreshed." : "Website cache not refreshed (web app unreachable); it refreshes on its own within the hour.");
}

try {
  if (command === "sync-to-s3") await syncToS3();
  else if (command === "variants") await backfillVariants();
  else { console.log("Usage: npm run media -- sync-to-s3|variants [--dry-run]"); process.exitCode = 1; }
} finally {
  await prisma.$disconnect();
}

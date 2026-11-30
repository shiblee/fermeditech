// Go-live: map every address of the old WordPress site (www.fermeditech.nl) to the new site with 301 redirects,
// so bookmarks, search results and links in old e-mails and printed material keep working.
//
//   npm run migrate:site                         Dry run against the live old sitemap: prints the plan, changes nothing.
//   npm run migrate:site -- --urls old-urls.txt  Use a list of old addresses (one per line; e.g. a Search Console export).
//   npm run migrate:site -- --csv plan.csv       Also write the plan as CSV for review by the client.
//   npm run migrate:site -- --apply              Save the redirects (source IMPORT, visible under Admin → Redirects).
//   --include-legacy                             Also redirect old test pages to the homepage (needs client OK, docs/01 §2).
//
// Sources of the mapping, in order: the page table agreed in the audit (docs/01 §2); old upload files that were
// imported into the media library (media.source_url); otherwise a suggestion by matching the last address segment
// against the new sitemap. Suggestions are only applied with --apply-suggestions, after review.
import { readFile, writeFile } from "node:fs/promises";
import { env } from "../core/env.js";
import { prisma } from "../core/db.js";
import { publicUrl } from "../core/storage.js";
import { normalizePath, upsertRedirect } from "../modules/redirects/routes.js";

const OLD_ORIGIN = process.env.OLD_SITE_URL || "https://www.fermeditech.nl";

/** Agreed in the audit (docs/01-reference-audit.md §2). Old Dutch pages go to the Dutch version. */
export const PAGE_MAP: Record<string, string> = {
  "/": "/nl",
  "/onderhoud-en-reparatie": "/nl/diensten/onderhoud-en-reparatie",
  "/vakantieleveringen": "/nl/vakantielevering",
  "/met-zuurstof-op-vakantie": "/nl/vakantielevering",
  "/storingsdienst": "/nl/diensten/storingsdienst",
  "/verkoop-en-verhuur": "/nl/diensten/verkoop-en-verhuur",
  "/trainingen": "/nl/diensten/trainingen",
  "/advies-op-maat": "/nl/diensten/advies-op-maat",
  "/fit-to-fly": "/nl/fit-to-fly",
  "/certificaten": "/nl/certificaten",
  "/mdr-regelgeving": "/nl/mdr-regelgeving",
  "/ondersteuning": "/nl/ondersteuning",
  "/sport-en-welzijn": "/nl/sport-en-welzijn",
  "/contact-informatie": "/nl/contact",
  "/privacy-policy": "/nl/privacybeleid",
  "/storingmeldingen": "/nl/diensten/storingsdienst",
  "/clients": "/portal",
};
/** Old test pages and theme demo posts; redirected to the homepage only with --include-legacy (client confirmation pending). */
export const LEGACY = ["/hartingbank", "/test", "/visualizer-demo-page", "/elementor-2946", "/the-most-popular-page-builder-included", "/presentations-play-role-in-market", "/a-digital-prescription-for-business"];
/** Application routes that are live but (being private) not in the sitemap. */
const APP_ROUTES = /^\/(portal)(\/|$)/;
/** WordPress archive and system addresses with no counterpart: sent to the homepage. */
const WP_ARCHIVE = /^\/(category|tag|author|feed|comments|wp-json|xmlrpc\.php|wp-login\.php|wp-admin)(\/|$)|\/(feed|uncategorized)$/;

export type Plan = { from: string; to: string | null; kind: "page" | "file" | "legacy" | "archive" | "suggestion" | "unmapped" | "file-missing"; verified: boolean | null; note: string };

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : undefined; };
const flag = (name: string) => process.argv.includes(name);

/** Reads <loc> entries, following sitemap indexes (WordPress: /wp-sitemap.xml, Yoast: /sitemap_index.xml). */
async function readSitemap(url: string, seen = new Set<string>()): Promise<string[]> {
  if (seen.has(url) || seen.size > 50) return [];
  seen.add(url);
  const res = await fetch(url, { headers: { "User-Agent": "site-migration-check/1.0" }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res?.ok) return [];
  const xml = await res.text();
  const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]!.replace(/&amp;/g, "&"));
  if (/<sitemapindex/i.test(xml)) return (await Promise.all(locs.map((l) => readSitemap(l, seen)))).flat();
  return locs;
}

async function oldAddresses(): Promise<string[]> {
  const file = arg("--urls");
  if (file) return (await readFile(file, "utf8")).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  for (const p of ["/wp-sitemap.xml", "/sitemap_index.xml", "/sitemap.xml"]) {
    const urls = await readSitemap(`${OLD_ORIGIN}${p}`);
    if (urls.length) { console.log(`Read ${urls.length} address(es) from ${OLD_ORIGIN}${p}`); return urls; }
  }
  console.warn(`No sitemap found on ${OLD_ORIGIN}; using the audited page list only.`);
  return Object.keys(PAGE_MAP);
}

/** Addresses the new site publishes (from its own sitemap), used to verify targets and suggest matches. */
async function newAddresses(): Promise<Set<string> | null> {
  const urls = await readSitemap(`${env.WEB_INTERNAL_URL}/sitemap.xml`);
  return urls.length ? new Set(urls.map((u) => normalizePath(u))) : null;
}

export async function buildPlan(addresses: string[], live: Set<string> | null, opts: { includeLegacy?: boolean } = {}): Promise<Plan[]> {
  const files = await prisma.media.findMany({ where: { sourceUrl: { not: null }, deletedAt: null }, select: { sourceUrl: true, storageKey: true, visibility: true } });
  const fileBySource = new Map(files.filter((f) => f.visibility === "PUBLIC").map((f) => [normalizePath(f.sourceUrl!), f.storageKey]));
  const seen = new Set<string>();
  const plan: Plan[] = [];
  const verify = (to: string) => (APP_ROUTES.test(to) ? true : live ? live.has(normalizePath(to)) : null);
  for (const raw of addresses) {
    const from = normalizePath(raw);
    if (seen.has(from)) continue;
    seen.add(from);
    if (PAGE_MAP[from]) {
      const to = PAGE_MAP[from]!;
      const ok = verify(to);
      let note = "Audit table";
      if (ok === false) {
        const page = await prisma.pageTranslation.findFirst({ where: { locale: "nl", slug: to.replace(/^\/nl\/?/, "") }, select: { status: true } });
        note = page ? `Page not published yet (${page.status.toLowerCase().replace("_", " ")}); apply again after publishing` : "Target page does not exist";
      }
      plan.push({ from, to, kind: "page", verified: ok, note });
      continue;
    }
    if (from.startsWith("/wp-content/uploads/")) {
      const key = fileBySource.get(from);
      plan.push(key ? { from, to: publicUrl(key), kind: "file", verified: true, note: "Imported into the media library" } : { from, to: null, kind: "file-missing", verified: null, note: "Not imported: upload it in Admin → Media if it is still needed" });
      continue;
    }
    if (LEGACY.includes(from)) { plan.push({ from, to: opts.includeLegacy ? "/nl" : null, kind: "legacy", verified: verify("/nl"), note: opts.includeLegacy ? "Test page → homepage" : "Test page: skipped until the client confirms (--include-legacy)" }); continue; }
    if (WP_ARCHIVE.test(from)) { plan.push({ from, to: "/nl", kind: "archive", verified: verify("/nl"), note: "WordPress archive/system address" }); continue; }
    const last = from.split("/").filter(Boolean).pop() ?? "";
    const match = live && last ? [...live].find((p) => p.startsWith("/nl/") && p.split("/").pop() === last) : undefined;
    plan.push(match ? { from, to: match, kind: "suggestion", verified: true, note: "Same last segment; check before applying" } : { from, to: null, kind: "unmapped", verified: null, note: "No match: choose a target in Admin → Redirects" });
  }
  return plan;
}

const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

async function main() {
  const apply = flag("--apply");
  const liveSet = await newAddresses();
  const plan = await buildPlan(await oldAddresses(), liveSet, { includeLegacy: flag("--include-legacy") });
  const live = plan.some((p) => p.verified !== null);
  if (!live) console.warn("New site not reachable at WEB_INTERNAL_URL: targets were not verified.");

  console.table(plan.map((p) => ({ from: p.from, to: p.to ?? "—", kind: p.kind, target: p.verified === null ? "?" : p.verified ? "ok" : "MISSING" })));
  const counts = plan.reduce<Record<string, number>>((a, p) => ((a[p.kind] = (a[p.kind] ?? 0) + 1), a), {});
  console.log("Summary:", counts);
  const broken = plan.filter((p) => p.to && p.verified === false);
  if (broken.length) console.warn(`${broken.length} target page(s) are not live yet, so these are not applied:\n${broken.map((b) => `  ${b.from} → ${b.to}: ${b.note}`).join("\n")}`);

  const out = arg("--csv");
  if (out) {
    await writeFile(out, ["from,to,kind,target_ok,note", ...plan.map((p) => [p.from, p.to, p.kind, p.verified, p.note].map(csvCell).join(","))].join("\n"));
    console.log(`Plan written to ${out}`);
  }

  if (!apply) { console.log("Dry run: nothing saved. Add --apply to save the redirects."); return; }
  const kinds = new Set(["page", "file", "legacy", "archive", ...(flag("--apply-suggestions") ? ["suggestion"] : [])]);
  let saved = 0;
  for (const p of plan) {
    if (!p.to || !kinds.has(p.kind) || p.verified === false) continue;
    if (p.from === "/") continue; // the web app already sends / to the visitor's language
    if (liveSet?.has(p.from)) continue; // never shadow a live page of the new site
    await upsertRedirect(prisma, p.from, p.to, "IMPORT", 301, `Old website (${p.kind})`);
    saved++;
  }
  console.log(`${saved} redirect(s) saved. Review them under Admin → Redirects.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { await main(); } finally { await prisma.$disconnect(); }
}

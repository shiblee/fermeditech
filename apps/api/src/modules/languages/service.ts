import { prisma } from "../../core/db.js";

let cached: { at: number; rows: Awaited<ReturnType<typeof load>> } | null = null;

const load = () => prisma.language.findMany({ orderBy: { sortOrder: "asc" } });

export async function languages() {
  if (!cached || Date.now() - cached.at > 10_000) cached = { at: Date.now(), rows: await load() };
  return cached.rows;
}

export function invalidateLanguages() {
  cached = null;
}

export async function enabledLocales(includeDisabled = false) {
  return (await languages()).filter((l) => includeDisabled || l.isEnabled).map((l) => l.code);
}

export async function defaultLocale() {
  return (await languages()).find((l) => l.isDefault)?.code ?? "nl";
}

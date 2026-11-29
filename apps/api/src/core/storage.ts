// Storage adapter. Development: local disk. Production: an S3-compatible
// implementation of the same interface (public bucket behind CDN, private bucket
// accessed only through short-lived signed URLs).
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { createHmac } from "node:crypto";
import path from "node:path";
import { env } from "./env.js";
import { safeEqual } from "./crypto.js";

export type Visibility = "PUBLIC" | "PRIVATE";

const root = path.resolve(env.STORAGE_DIR);
export const publicDir = path.join(root, "public");
export const privateDir = path.join(root, "private");

const dirFor = (v: Visibility) => (v === "PUBLIC" ? publicDir : privateDir);

/** Keys are random (never user-supplied), so path traversal is not possible; still validated. */
const KEY = /^[A-Za-z0-9_-]+(\.[a-z0-9]+)?$/;

function resolveKey(v: Visibility, key: string) {
  if (!KEY.test(key)) throw new Error("Invalid storage key");
  return path.join(dirFor(v), key);
}

export async function putObject(v: Visibility, key: string, data: Buffer) {
  await mkdir(dirFor(v), { recursive: true });
  await writeFile(resolveKey(v, key), data, { flag: "wx" });
}

export async function deleteObject(v: Visibility, key: string) {
  await unlink(resolveKey(v, key)).catch(() => undefined);
}

export const publicUrl = (key: string) => `/media/${key}`;

/** Signed, expiring URL for private files (default 5 minutes). */
export function signedUrl(key: string, ttlSeconds = 300) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = createHmac("sha256", env.APP_ENCRYPTION_KEY).update(`${key}:${exp}`).digest("base64url");
  return `/api/files/${key}?exp=${exp}&sig=${sig}`;
}

export function verifySignedUrl(key: string, exp: string, sig: string): string | null {
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum < Date.now() / 1000) return null;
  const expected = createHmac("sha256", env.APP_ENCRYPTION_KEY).update(`${key}:${expNum}`).digest("base64url");
  return safeEqual(expected, sig) ? resolveKey("PRIVATE", key) : null;
}

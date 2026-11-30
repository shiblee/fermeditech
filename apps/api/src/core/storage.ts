// Storage adapter with two drivers behind one interface:
//  - local (development, single server): files on disk under STORAGE_DIR, public files served at /media.
//  - s3 (production): any S3-compatible service (AWS S3, Cloudflare R2, MinIO, Scaleway, …).
//    Public files live in a public bucket behind a CDN (S3_PUBLIC_URL); private files live in a private
//    bucket and are only ever streamed through the API after checking a short-lived signed URL.
// Code outside this module never touches the disk or the bucket directly.
import { access, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { createHmac } from "node:crypto";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "./env.js";
import { safeEqual } from "./crypto.js";
import { AppError } from "./errors.js";

export type Visibility = "PUBLIC" | "PRIVATE";

/** Keys are random (never user-supplied), so path traversal is not possible; still validated. */
const KEY = /^[A-Za-z0-9_-]+(\.[a-z0-9]+)?$/;
function checkKey(key: string) {
  if (!KEY.test(key)) throw new Error("Invalid storage key");
  return key;
}

const CONTENT_TYPES: Record<string, string> = { pdf: "application/pdf", json: "application/json", jpg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif", gif: "image/gif" };
const contentType = (key: string) => CONTENT_TYPES[key.split(".").pop() ?? ""] ?? "application/octet-stream";

interface Driver {
  put(v: Visibility, key: string, data: Buffer): Promise<void>;
  get(v: Visibility, key: string): Promise<Buffer | null>;
  remove(v: Visibility, key: string): Promise<void>;
  exists(v: Visibility, key: string): Promise<boolean>;
}

const root = path.resolve(env.STORAGE_DIR);
export const publicDir = path.join(root, "public");
const privateDir = path.join(root, "private");
const dirFor = (v: Visibility) => (v === "PUBLIC" ? publicDir : privateDir);

const localDriver: Driver = {
  async put(v, key, data) {
    await mkdir(dirFor(v), { recursive: true });
    await writeFile(path.join(dirFor(v), key), data, { flag: "wx" });
  },
  get: (v, key) => readFile(path.join(dirFor(v), key)).catch(() => null),
  remove: (v, key) => unlink(path.join(dirFor(v), key)).catch(() => undefined),
  exists: (v, key) => access(path.join(dirFor(v), key)).then(() => true, () => false),
};

function s3Driver(): Driver {
  const client = new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT || undefined,
    forcePathStyle: env.S3_FORCE_PATH_STYLE === "true",
    credentials: env.S3_ACCESS_KEY_ID ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY } : undefined,
  });
  const bucket = (v: Visibility) => (v === "PUBLIC" ? env.S3_BUCKET_PUBLIC : env.S3_BUCKET_PRIVATE);
  const notFound = (e: unknown) => (e as { name?: string; $metadata?: { httpStatusCode?: number } }).name === "NoSuchKey" || (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404;
  return {
    async put(v, key, data) {
      await client.send(new PutObjectCommand({
        Bucket: bucket(v), Key: key, Body: data, ContentType: contentType(key),
        // Keys are content-addressed by a random token and never rewritten, so public files can be cached forever.
        CacheControl: v === "PUBLIC" ? "public, max-age=31536000, immutable" : "private, no-store",
        IfNoneMatch: "*",
      }));
    },
    async get(v, key) {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket: bucket(v), Key: key }));
        return Buffer.from(await out.Body!.transformToByteArray());
      } catch (e) {
        if (notFound(e)) return null;
        throw e;
      }
    },
    async remove(v, key) { await client.send(new DeleteObjectCommand({ Bucket: bucket(v), Key: key })); },
    async exists(v, key) {
      try { await client.send(new HeadObjectCommand({ Bucket: bucket(v), Key: key })); return true; } catch (e) { if (notFound(e)) return false; throw e; }
    },
  };
}

export const storageDriver = env.STORAGE_DRIVER;
const driver: Driver = env.STORAGE_DRIVER === "s3" ? s3Driver() : localDriver;

export async function putObject(v: Visibility, key: string, data: Buffer) { await driver.put(v, checkKey(key), data); }
/** File contents, or null when the file does not exist. */
export async function getObject(v: Visibility, key: string) { return driver.get(v, checkKey(key)); }
/** File contents; a 404 error when the file is missing. */
export async function requireObject(v: Visibility, key: string) {
  const data = await getObject(v, key);
  if (!data) throw new AppError(404, "FILE_MISSING", "The file could not be found. It may have been removed under the retention policy.");
  return data;
}
export async function deleteObject(v: Visibility, key: string) { await driver.remove(v, checkKey(key)).catch(() => undefined); }
export async function objectExists(v: Visibility, key: string) { return driver.exists(v, checkKey(key)); }
export { contentType as storageContentType };

/** Address of a public file: the CDN in production, /media locally. */
export const publicUrl = (key: string) => (env.STORAGE_DRIVER === "s3" ? `${env.S3_PUBLIC_URL.replace(/\/$/, "")}/${key}` : `/media/${key}`);

/** Accepts a stored variant value (a key, or an older "/media/<key>" address) and returns its current address. */
export const variantUrl = (value: string) => (value.startsWith("/media/") ? publicUrl(value.slice(7)) : /^https?:\/\//.test(value) ? value : publicUrl(value));

/** Image variant addresses by name ("480", "960", "1600" WebP; "avif-480", … AVIF). */
export function variantUrls(visibility: string, variants: unknown): Record<string, string> {
  return Object.fromEntries(Object.entries((variants ?? {}) as Record<string, string>).map(([k, v]) => [k, visibility === "PUBLIC" ? variantUrl(v) : signedUrl(v.replace(/^\/media\//, ""))]));
}

/** Signed, expiring URL for private files (default 5 minutes). */
export function signedUrl(key: string, ttlSeconds = 300) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = createHmac("sha256", env.APP_ENCRYPTION_KEY).update(`${key}:${exp}`).digest("base64url");
  return `/api/files/${key}?exp=${exp}&sig=${sig}`;
}

/** Returns the key when the signature is valid and unexpired, otherwise null. */
export function verifySignedUrl(key: string, exp: string, sig: string): string | null {
  const expNum = Number(exp);
  if (!KEY.test(key) || !Number.isFinite(expNum) || expNum < Date.now() / 1000) return null;
  const expected = createHmac("sha256", env.APP_ENCRYPTION_KEY).update(`${key}:${expNum}`).digest("base64url");
  return safeEqual(expected, sig) ? key : null;
}

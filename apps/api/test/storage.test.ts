// Phase 7b: storage interface, malware scanning (clamd INSTREAM) and AVIF variants.
import net from "node:net";
import request from "supertest";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/core/db.js";
import { clamdScan, scanBuffer, setScanner } from "../src/core/scan.js";
import { deleteObject, getObject, objectExists, putObject, signedUrl, variantUrls } from "../src/core/storage.js";
import { storeFile } from "../src/modules/media/routes.js";
import { mediaUrls } from "../src/modules/catalogue/service.js";
import { app } from "./helpers.js";

// The standard harmless anti-virus test string (built in parts so this file itself is not flagged).
const EICAR = ["X5O!P%@AP[4\\PZX54(P^)7CC)7}$", "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"].join("");

/** A minimal clamd: reads the INSTREAM chunks and answers like the real daemon. */
let server: net.Server;
let port = 0;
beforeAll(async () => {
  server = net.createServer((sock) => {
    let buf = Buffer.alloc(0);
    sock.on("data", (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      if (!buf.subarray(0, 10).equals(Buffer.from("zINSTREAM\0"))) return;
      let off = 10;
      const parts: Buffer[] = [];
      while (off + 4 <= buf.length) {
        const len = buf.readUInt32BE(off);
        if (len === 0) {
          const body = Buffer.concat(parts).toString("latin1");
          sock.end(body.includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE") ? "stream: Eicar-Test-Signature FOUND\0" : "stream: OK\0");
          return;
        }
        if (off + 4 + len > buf.length) return;
        parts.push(buf.subarray(off + 4, off + 4 + len));
        off += 4 + len;
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as net.AddressInfo).port;
});
afterAll(async () => {
  setScanner(null);
  server.close();
  await prisma.$disconnect();
});

describe("malware scanning", () => {
  it("speaks the clamd INSTREAM protocol, including multi-chunk files", async () => {
    expect(await clamdScan(Buffer.alloc(200_000, 65), "127.0.0.1", port)).toBe("stream: OK");
    expect(await scanBuffer(Buffer.from(`%PDF-1.4\n${EICAR}`), { host: "127.0.0.1", port })).toEqual({ status: "INFECTED", signature: "Eicar-Test-Signature" });
    expect(await scanBuffer(Buffer.from("%PDF-1.4 clean"), { host: "127.0.0.1", port })).toEqual({ status: "CLEAN" });
  });

  it("fails closed when a configured scanner cannot be reached", async () => {
    await expect(scanBuffer(Buffer.from("x"), { host: "127.0.0.1", port: 1 })).rejects.toMatchObject({ status: 503 });
  });

  it("refuses infected uploads and records clean ones as scanned", async () => {
    // Route uploads to the fake daemon (scanBuffer itself would call the override again).
    setScanner(async (d) => {
      const reply = await clamdScan(d, "127.0.0.1", port);
      return reply.endsWith("OK") ? { status: "CLEAN" } : { status: "INFECTED", signature: reply.split(": ")[1]!.replace(" FOUND", "") };
    });
    await expect(storeFile(Buffer.from(`%PDF-1.4\n${EICAR}`), "bad.pdf", "PRIVATE", null)).rejects.toMatchObject({ status: 422 });
    const ok = await storeFile(Buffer.from("%PDF-1.4\n%%EOF"), "ok.pdf", "PRIVATE", null);
    expect(ok.scanStatus).toBe("CLEAN");
    await deleteObject("PRIVATE", ok.storageKey);
    await prisma.media.delete({ where: { id: ok.id } });
    setScanner(null);
  });
});

describe("storage and images", () => {
  it("stores, reads and serves private files only through valid signed links", async () => {
    const key = `test-${Date.now()}.pdf`;
    await putObject("PRIVATE", key, Buffer.from("%PDF-1.4 private"));
    expect((await getObject("PRIVATE", key))?.toString()).toBe("%PDF-1.4 private");
    expect(await objectExists("PRIVATE", key)).toBe(true);
    const ok = await request(app).get(signedUrl(key));
    expect(ok.status).toBe(200);
    expect(ok.headers["content-type"]).toBe("application/pdf");
    expect(ok.headers["cache-control"]).toContain("no-store");
    expect((await request(app).get(signedUrl(key).replace(/sig=[^&]+/, "sig=forged"))).status).toBe(403);
    await deleteObject("PRIVATE", key);
    expect(await getObject("PRIVATE", key)).toBeNull();
    expect((await request(app).get(signedUrl(key))).status).toBe(404);
  });

  it("makes WebP and AVIF variants and offers both as source sets", async () => {
    const png = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#3366cc" } }).png().toBuffer();
    const m = await storeFile(png, "blue.png", "PUBLIC", null);
    const v = m.variants as Record<string, string>;
    expect(Object.keys(v).sort()).toEqual(["480", "960", "avif-480", "avif-960"]);
    expect((await sharp((await getObject("PUBLIC", v["avif-480"]!))!).metadata()).format).toBe("heif");
    const urls = mediaUrls(m, "nl");
    expect(urls.srcSet).toMatch(/^\/media\/\S+-480\.webp 480w, \/media\/\S+-960\.webp 960w$/);
    expect(urls.avifSrcSet).toMatch(/-480\.avif 480w/);
    // Older records stored "/media/<key>" addresses; they still resolve.
    expect(variantUrls("PUBLIC", { "480": "/media/abc-480.webp" })["480"]).toBe("/media/abc-480.webp");
    for (const k of [m.storageKey, ...Object.values(v)]) await deleteObject("PUBLIC", k);
    await prisma.media.delete({ where: { id: m.id } });
  });
});

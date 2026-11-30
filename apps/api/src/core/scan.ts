// Malware scanning of uploads through a ClamAV daemon (clamd), using its INSTREAM command over TCP.
// Without CLAMAV_HOST nothing is scanned (development). When a scanner is configured but cannot be
// reached, uploads are refused (fail closed) rather than stored unscanned.
import net from "node:net";
import { env } from "./env.js";
import { AppError } from "./errors.js";

export type ScanResult = { status: "CLEAN" } | { status: "INFECTED"; signature: string } | { status: "SKIPPED" };

const CHUNK = 64 * 1024;

export function clamdScan(data: Buffer, host: string, port: number, timeoutMs = 30_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    let reply = "";
    socket.setTimeout(timeoutMs, () => socket.destroy(new Error("ClamAV scan timed out")));
    socket.on("error", reject);
    socket.on("data", (d) => { reply += d.toString("utf8"); });
    socket.on("end", () => resolve(reply.replace(/\0/g, "").trim()));
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let i = 0; i < data.length; i += CHUNK) {
        const part = data.subarray(i, i + CHUNK);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(part.length);
        socket.write(len);
        socket.write(part);
      }
      socket.write(Buffer.alloc(4)); // zero-length chunk ends the stream
    });
  });
}

let override: ((data: Buffer) => Promise<ScanResult>) | null = null;
/** Tests point the scanner at a fake clamd. */
export function setScanner(fn: ((data: Buffer) => Promise<ScanResult>) | null) { override = fn; }

export async function scanBuffer(data: Buffer, opts: { host?: string; port?: number } = {}): Promise<ScanResult> {
  if (override) return override(data);
  const host = opts.host ?? env.CLAMAV_HOST;
  if (!host) return { status: "SKIPPED" };
  let reply: string;
  try {
    reply = await clamdScan(data, host, opts.port ?? env.CLAMAV_PORT);
  } catch (e) {
    console.error("[scan] ClamAV unavailable:", (e as Error).message);
    throw new AppError(503, "SCANNER_UNAVAILABLE", "Files cannot be checked for viruses right now. Please try again in a few minutes.");
  }
  // Replies: "stream: OK", "stream: <signature> FOUND", "INSTREAM size limit exceeded. ERROR"
  if (/: OK$/.test(reply)) return { status: "CLEAN" };
  const found = /: (.+) FOUND$/.exec(reply);
  if (found) return { status: "INFECTED", signature: found[1]! };
  if (/size limit/i.test(reply)) throw new AppError(413, "FILE_TOO_LARGE_TO_SCAN", "This file is too large to be checked for viruses.");
  console.error("[scan] Unexpected ClamAV reply:", reply);
  throw new AppError(503, "SCANNER_UNAVAILABLE", "Files cannot be checked for viruses right now. Please try again in a few minutes.");
}

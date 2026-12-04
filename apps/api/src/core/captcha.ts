// Simple arithmetic captcha ("2 + 2 = ?") for the staff sign-in. It stops generic bots, not a targeted
// attacker; the login rate limit and account lock-out still apply. The token carries only an HMAC of the
// answer (never the numbers), expires after 10 minutes and can be used once.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "./env.js";

const TTL_MS = 10 * 60_000;
const used = new Map<string, number>(); // nonce → expiry
const key = () => createHmac("sha256", env.APP_ENCRYPTION_KEY).update("captcha-v1").digest();
const sign = (answer: number, nonce: string, exp: number) => createHmac("sha256", key()).update(`${answer}.${nonce}.${exp}`).digest("base64url");

export function issueCaptcha() {
  const a = randomInt(1, 10);
  const b = randomInt(1, 10);
  const nonce = randomBytes(12).toString("base64url");
  const exp = Date.now() + TTL_MS;
  return { question: `${a} + ${b}`, token: `${nonce}.${exp}.${sign(a + b, nonce, exp)}` };
}

/** True once per token for the right answer. */
export function verifyCaptcha(token: string | undefined, answer: string | number | undefined): boolean {
  const now = Date.now();
  for (const [n, e] of used) if (e < now) used.delete(n);
  const [nonce, expRaw, mac] = String(token ?? "").split(".");
  const exp = Number(expRaw);
  const value = Number(String(answer ?? "").trim());
  if (!nonce || !mac || !Number.isFinite(exp) || exp < now || !Number.isInteger(value) || used.has(nonce)) return false;
  const expected = Buffer.from(sign(value, nonce, exp));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  used.set(nonce, exp);
  return true;
}

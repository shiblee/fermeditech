// Test accounts for the browser tests (apps/web/e2e): an admin (the browser tests only look at admin
// screens, they change nothing). Fresh random passwords on every run; written to the given
// JSON file, which must stay out of git. Refuses to run in production.
//   npm run e2e:users -- ../web/e2e/.users.json
//   npm run e2e:users -- --remove
import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { generateSecret } from "otplib";
import { env } from "../core/env.js";
import { prisma } from "../core/db.js";
import { encrypt } from "../core/crypto.js";

const ADMIN = "e2e-admin@e2e.invalid";

if (env.NODE_ENV === "production") {
  console.error("e2e-users: refusing to create test accounts in production");
  process.exit(1);
}

try {
  await prisma.user.deleteMany({ where: { email: { in: [ADMIN, "e2e-customer@e2e.invalid", "e2e-auditor@e2e.invalid", "e2e-manufacturer@e2e.invalid"] } } });
  await prisma.manufacturer.deleteMany({ where: { name: "E2E Test Manufacturer", products: { none: {} } } }); // left over from the removed manufacturer portal
  if (process.argv.includes("--remove")) {
    console.log("e2e-users: test accounts removed");
  } else {
    const out = process.argv[2];
    if (!out) throw new Error("usage: e2e-users <output.json> | --remove");
    const password = `E2e-${randomBytes(12).toString("hex")}`;
    const passwordHash = await argon2.hash(password);
    const mfaSecret = generateSecret();
    await prisma.user.create({
      data: { email: ADMIN, type: "ADMIN", name: "E2E Admin", passwordHash, emailVerifiedAt: new Date(), mfaSecretEnc: encrypt(mfaSecret), mfaEnabledAt: new Date() },
    });
    writeFileSync(out, JSON.stringify({ admin: { email: ADMIN, password, mfaSecret } }, null, 2), { mode: 0o600 });
    console.log(`e2e-users: test accounts ready, details in ${out}`);
  }
} finally {
  await prisma.$disconnect();
}

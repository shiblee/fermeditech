// Test accounts for the browser tests (apps/web/e2e): a read-only Auditor (sees every admin screen,
// can change nothing), a portal customer and a manufacturer account (of a test manufacturer without products). Fresh random passwords on every run; written to the given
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
import { ensureCustomer } from "../modules/portal/accounts.js";

const STAFF = "e2e-auditor@e2e.invalid";
const CUSTOMER = "e2e-customer@e2e.invalid";
const MANUFACTURER = "e2e-manufacturer@e2e.invalid";
const MANUFACTURER_NAME = "E2E Test Manufacturer";

if (env.NODE_ENV === "production") {
  console.error("e2e-users: refusing to create test accounts in production");
  process.exit(1);
}

try {
  await prisma.user.deleteMany({ where: { email: { in: [STAFF, CUSTOMER, MANUFACTURER] } } });
  await prisma.manufacturer.deleteMany({ where: { name: MANUFACTURER_NAME, products: { none: {} } } });
  if (process.argv.includes("--remove")) {
    console.log("e2e-users: test accounts removed");
  } else {
    const out = process.argv[2];
    if (!out) throw new Error("usage: e2e-users <output.json> | --remove");
    const password = `E2e-${randomBytes(12).toString("hex")}`;
    const passwordHash = await argon2.hash(password);
    const mfaSecret = generateSecret();
    const auditor = await prisma.role.findUniqueOrThrow({ where: { key: "auditor" } });
    await prisma.user.create({
      data: { email: STAFF, type: "STAFF", firstName: "E2E", lastName: "Auditor", passwordHash, emailVerifiedAt: new Date(), mfaSecretEnc: encrypt(mfaSecret), mfaEnabledAt: new Date(), roles: { create: { roleId: auditor.id } } },
    });
    const customer = await prisma.user.create({ data: { email: CUSTOMER, type: "CUSTOMER", firstName: "E2E", lastName: "Customer", passwordHash, emailVerifiedAt: new Date() } });
    await prisma.$transaction((tx) => ensureCustomer(tx, customer.id));
    const m = await prisma.manufacturer.create({ data: { name: MANUFACTURER_NAME, slug: "e2e-test-manufacturer", weeklyDigest: false } });
    await prisma.user.create({ data: { email: MANUFACTURER, type: "MANUFACTURER", manufacturerId: m.id, firstName: "E2E", lastName: "Manufacturer", locale: "en", passwordHash, emailVerifiedAt: new Date() } });
    writeFileSync(out, JSON.stringify({ staff: { email: STAFF, password, mfaSecret }, customer: { email: CUSTOMER, password }, manufacturer: { email: MANUFACTURER, password } }, null, 2), { mode: 0o600 });
    console.log(`e2e-users: test accounts ready, details in ${out}`);
  }
} finally {
  await prisma.$disconnect();
}

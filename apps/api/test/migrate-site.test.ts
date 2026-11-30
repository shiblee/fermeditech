// Phase 7c: old-site address mapping.
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/core/db.js";
import { buildPlan } from "../src/scripts/migrate-site.js";

const SOURCE = `https://www.fermeditech.nl/wp-content/uploads/2025/07/test-${Date.now()}.pdf`;
afterAll(async () => {
  await prisma.media.deleteMany({ where: { sourceUrl: SOURCE } });
  await prisma.$disconnect();
});

describe("old site migration plan", () => {
  it("maps audited pages, imported files, archives and legacy pages; verifies targets", async () => {
    const m = await prisma.media.create({ data: { storageKey: `mig-${Date.now()}.pdf`, originalName: "manual.pdf", mimeType: "application/pdf", sizeBytes: 1, checksum: "x", visibility: "PUBLIC", sourceUrl: SOURCE } });
    const live = new Set(["/nl", "/nl/contact", "/nl/diensten/storingsdienst"]);
    const plan = await buildPlan([
      "https://www.fermeditech.nl/contact-informatie/",
      "https://www.fermeditech.nl/contact-informatie",
      "https://www.fermeditech.nl/storingmeldingen/",
      "https://www.fermeditech.nl/fit-to-fly/",
      SOURCE,
      "https://www.fermeditech.nl/wp-content/uploads/2025/07/gone.pdf",
      "https://www.fermeditech.nl/author/admin/",
      "https://www.fermeditech.nl/test/",
      "https://www.fermeditech.nl/clients/",
      "https://www.fermeditech.nl/iets-onbekends/",
    ], live);
    const by = Object.fromEntries(plan.map((p) => [p.from, p]));
    expect(plan.filter((p) => p.from === "/contact-informatie")).toHaveLength(1); // trailing slash duplicates collapse
    expect(by["/contact-informatie"]).toMatchObject({ to: "/nl/contact", kind: "page", verified: true });
    expect(by["/storingmeldingen"]).toMatchObject({ to: "/nl/diensten/storingsdienst", verified: true });
    expect(by["/fit-to-fly"]).toMatchObject({ to: "/nl/fit-to-fly", verified: false });
    expect(by[new URL(SOURCE).pathname]).toMatchObject({ to: `/media/${m.storageKey}`, kind: "file" });
    expect(by["/wp-content/uploads/2025/07/gone.pdf"]).toMatchObject({ to: null, kind: "file-missing" });
    expect(by["/author/admin"]).toMatchObject({ to: "/nl", kind: "archive" });
    expect(by["/test"]).toMatchObject({ to: null, kind: "legacy" }); // needs --include-legacy
    expect(by["/clients"]).toMatchObject({ to: "/portal", verified: true });
    expect(by["/iets-onbekends"]).toMatchObject({ to: null, kind: "unmapped" });
  });
});

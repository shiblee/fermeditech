import { describe, expect, it } from "vitest";
import {
  ALL_PERMISSIONS, ROLE_SEEDS, permissionsForRole, canTransition, transitionPermission,
  checkBrandContrast, contrastRatio, DEFAULT_BRAND, techTextColor, tint, parseBlock, slugify, SLUG_PATTERN, FLAT_SLUG_PATTERN,
} from "./index";

describe("permissions", () => {
  it("gives super admin every permission and keys are unique", () => {
    const sa = ROLE_SEEDS.find((r) => r.key === "super_admin")!;
    expect(permissionsForRole(sa)).toHaveLength(ALL_PERMISSIONS.length);
    expect(new Set(ALL_PERMISSIONS).size).toBe(ALL_PERMISSIONS.length);
  });
  it("only references valid permission keys", () => {
    for (const r of ROLE_SEEDS) for (const p of permissionsForRole(r)) expect(ALL_PERMISSIONS).toContain(p);
  });
  it("keeps translators away from publishing and the auditor read-only", () => {
    const tr = permissionsForRole(ROLE_SEEDS.find((r) => r.key === "translator")!);
    expect(tr).not.toContain("pages.publish");
    const aud = permissionsForRole(ROLE_SEEDS.find((r) => r.key === "auditor")!);
    expect(aud.every((p) => p.endsWith(".view"))).toBe(true);
  });
  it("requires MFA for every staff role", () => {
    expect(ROLE_SEEDS.filter((r) => r.type === "STAFF").every((r) => r.requiresMfa)).toBe(true);
  });
});

describe("workflows", () => {
  it("validates transitions", () => {
    expect(canTransition("publication", "DRAFT", "PUBLISHED")).toBe(true);
    expect(canTransition("publication", "ARCHIVED", "PUBLISHED")).toBe(false);
    expect(canTransition("serviceRequest", "SUBMITTED", "COMPLETED")).toBe(false);
    expect(canTransition("holiday", "REQUIREMENTS_REVIEW", "AVAILABILITY_CONFIRMED")).toBe(true);
  });
  it("maps sensitive transitions to stronger permissions", () => {
    expect(transitionPermission("publication", "PUBLISHED")).toBe("publish");
    expect(transitionPermission("deviceRegistration", "APPROVED")).toBe("approve");
    expect(transitionPermission("publication", "IN_REVIEW")).toBe("transition");
  });
});

describe("contrast", () => {
  it("matches measured values from the design system", () => {
    expect(contrastRatio("#0756B5", "#FFFFFF")).toBe(6.98);
    expect(contrastRatio("#1E7395", "#FFFFFF")).toBe(5.33);
    expect(contrastRatio("#009FD9", "#FFFFFF")).toBe(3.02);
  });
  it("keeps the logo colours: tech = logo blue, accent = logo red", () => {
    expect(DEFAULT_BRAND.tech).toBe("#2890BA");
    expect(DEFAULT_BRAND.accent).toBe("#D6323B");
  });
  it("accepts the default palette and rejects a pale primary", () => {
    expect(checkBrandContrast(DEFAULT_BRAND)).toEqual([]);
    const issues = checkBrandContrast({ ...DEFAULT_BRAND, primary: "#7FB3F0" });
    expect(issues.length).toBeGreaterThan(0);
    expect(checkBrandContrast({ ...DEFAULT_BRAND, primary: issues[0]!.suggestion })).toEqual([]);
  });
  it("derives a text-safe tech blue", () => {
    expect(contrastRatio(techTextColor("#009FD9"), "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(techTextColor(DEFAULT_BRAND.tech), "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
  });
  it("keeps tech-blue text readable on the page background and light-blue sections", () => {
    for (const tech of [DEFAULT_BRAND.tech, "#009FD9", "#3FA9D6"]) {
      expect(contrastRatio(techTextColor(tech), "#F6F9FC"), tech).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(techTextColor(tech), tint(tech, 0.9)), tech).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("blocks", () => {
  it("rejects javascript: links and unknown section types", () => {
    expect(parseBlock("cta", { title: "x", primary: { label: "a", href: "javascript:alert(1)" } }).success).toBe(false);
    expect(parseBlock("evil", {}).success).toBe(false);
  });
  it("accepts a valid hero", () => {
    expect(parseBlock("hero", { slides: [{ title: "Hi" }] }).success).toBe(true);
  });
});

describe("slugs", () => {
  it("normalises Dutch text", () => {
    expect(slugify("Onderhoud & Reparatie")).toBe("onderhoud-reparatie");
    expect(slugify("Kröber 4.0")).toBe("krober-4-0");
    expect(slugify("AirSep Intensity 8 L / 10 L")).toBe("airsep-intensity-8-l-10-l");
    expect(FLAT_SLUG_PATTERN.test(slugify(" -- Zuurstof / reizen -- "))).toBe(true);
    expect(FLAT_SLUG_PATTERN.test("a/b")).toBe(false);
    expect(SLUG_PATTERN.test("diensten/onderhoud-en-reparatie")).toBe(true);
    expect(SLUG_PATTERN.test("../etc")).toBe(false);
  });
});

import { computeTotals as quoteTotals } from "./quotes";
describe("quotation totals", () => {
  it("rounds discount and VAT per line", () => {
    const t = quoteTotals([{ quantity: 3, unitPriceCents: 333, vatRateBp: 2100, discountBp: 1250 }]);
    expect(t.subtotalCents).toBe(999 - 125);
    expect(t.vatCents).toBe(Math.round(874 * 0.21));
  });
});

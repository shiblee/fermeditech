// Consent and first-party analytics (spec §28, §32), plus operational reports (BI).
// Privacy by design: no IP addresses or cookies are stored. A visitor is identified per day by a
// keyed hash of IP + user agent + date (the key never leaves the server, so it cannot be reversed
// or linked across days). Events are only sent after consent; DNT / GPC and bots are ignored.
import { Router, type Request } from "express";
import { createHmac } from "node:crypto";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { env } from "../../core/env.js";
import { ah } from "../../core/errors.js";
import { parseBody, parseQuery } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { getSettingsMap } from "../settings/service.js";

export const publicAnalyticsRouter = Router();
export const adminReportsRouter = Router();

export const POLICY_VERSION = "2026-12";
const BOT = /bot|crawl|spider|slurp|bingpreview|headless|lighthouse|facebookexternalhit|preview/i;

const dailyVisitor = (req: Request) => {
  const day = new Date().toISOString().slice(0, 10);
  return createHmac("sha256", env.APP_ENCRYPTION_KEY).update(`${day}|${req.ip ?? ""}|${req.get("user-agent") ?? ""}`).digest("base64url").slice(0, 22);
};
const deviceOf = (ua: string) => (/ipad|tablet/i.test(ua) ? "tablet" : /mobi|android|iphone/i.test(ua) ? "mobile" : "desktop");

/** Consent choice (necessary is implied). Stored against a random, first-party consent id. */
publicAnalyticsRouter.post(
  "/consent",
  rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: false, legacyHeaders: false }),
  ah(async (req, res) => {
    const b = parseBody(z.object({ consentId: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/), analytics: z.boolean(), marketing: z.boolean().default(false) }), req);
    await prisma.consentRecord.createMany({
      data: [
        { subjectKey: `anon:${b.consentId}`, purpose: "ANALYTICS", granted: b.analytics, policyVersion: POLICY_VERSION },
        { subjectKey: `anon:${b.consentId}`, purpose: "MARKETING", granted: b.marketing, policyVersion: POLICY_VERSION },
      ],
    });
    res.status(204).end();
  }),
);

const EVENT_TYPES = ["pageview", "download", "form_submit", "search", "phone_click"] as const;

publicAnalyticsRouter.post(
  "/events",
  rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: false, legacyHeaders: false }),
  ah(async (req, res) => {
    const ua = req.get("user-agent") ?? "";
    const optOut = req.get("dnt") === "1" || req.get("sec-gpc") === "1";
    if (optOut || BOT.test(ua) || !(await getSettingsMap(["features"])).features?.analytics) { res.status(204).end(); return; }
    const b = parseBody(z.object({
      type: z.enum(EVENT_TYPES),
      path: z.string().max(300).regex(/^\//),
      locale: z.string().max(10).default(""),
      referrer: z.string().max(500).default(""),
      label: z.string().trim().max(120).default(""), // download file, form id, search term
    }), req);
    let referrerHost: string | null = null;
    try { referrerHost = b.referrer ? new URL(b.referrer).hostname.replace(/^www\./, "") : null; } catch { referrerHost = null; }
    if (referrerHost && env.WEB_ORIGIN.includes(referrerHost)) referrerHost = null; // internal navigation
    await prisma.analyticsEvent.create({
      data: {
        sessionId: dailyVisitor(req), type: b.type, path: b.path.split("?")[0]!.slice(0, 300), locale: b.locale,
        referrerHost, device: deviceOf(ua), meta: b.label ? { label: b.label.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[e-mail]") } : undefined,
      },
    });
    res.status(204).end();
  }),
);

/* ───── Reports ───── */

const day = (d: Date) => d.toISOString().slice(0, 10);

adminReportsRouter.get(
  "/website",
  requirePermission("analytics.view"),
  ah(async (req, res) => {
    const { days } = parseQuery(z.object({ days: z.coerce.number().int().min(7).max(365).default(30) }), req);
    const since = new Date(Date.now() - days * 86_400_000);
    const prevSince = new Date(since.getTime() - days * 86_400_000);
    const [daily, pages, referrers, devices, events, prev, locales, searches] = await Promise.all([
      prisma.$queryRaw<{ day: Date; views: bigint; visitors: bigint }[]>`
        SELECT date_trunc('day', created_at) AS day, count(*) AS views, count(DISTINCT session_id) AS visitors
        FROM analytics_events WHERE type = 'pageview' AND created_at >= ${since} GROUP BY 1 ORDER BY 1`,
      prisma.$queryRaw<{ path: string; views: bigint }[]>`
        SELECT path, count(*) AS views FROM analytics_events WHERE type = 'pageview' AND created_at >= ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 15`,
      prisma.$queryRaw<{ host: string; visits: bigint }[]>`
        SELECT referrer_host AS host, count(DISTINCT session_id) AS visits FROM analytics_events WHERE type = 'pageview' AND referrer_host IS NOT NULL AND created_at >= ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      prisma.$queryRaw<{ device: string; visitors: bigint }[]>`
        SELECT coalesce(device, 'unknown') AS device, count(DISTINCT session_id) AS visitors FROM analytics_events WHERE created_at >= ${since} GROUP BY 1 ORDER BY 2 DESC`,
      prisma.$queryRaw<{ type: string; label: string | null; count: bigint }[]>`
        SELECT type, meta->>'label' AS label, count(*) AS count FROM analytics_events WHERE type <> 'pageview' AND created_at >= ${since} GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 40`,
      prisma.$queryRaw<{ views: bigint; visitors: bigint }[]>`
        SELECT count(*) AS views, count(DISTINCT session_id || date_trunc('day', created_at)::text) AS visitors FROM analytics_events WHERE type = 'pageview' AND created_at >= ${prevSince} AND created_at < ${since}`,
      prisma.$queryRaw<{ locale: string; views: bigint }[]>`
        SELECT locale, count(*) AS views FROM analytics_events WHERE type = 'pageview' AND created_at >= ${since} GROUP BY 1 ORDER BY 2 DESC`,
      prisma.$queryRaw<{ label: string; count: bigint }[]>`
        SELECT meta->>'label' AS label, count(*) AS count FROM analytics_events WHERE type = 'search' AND created_at >= ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
    ]);
    // Fill missing days with zero so the time axis is continuous.
    const byDay = new Map(daily.map((d) => [day(d.day), d]));
    const series = Array.from({ length: days }, (_, i) => {
      const k = day(new Date(since.getTime() + (i + 1) * 86_400_000));
      const d = byDay.get(k);
      return { day: k, views: Number(d?.views ?? 0), visitors: Number(d?.visitors ?? 0) };
    });
    const sum = (k: "views" | "visitors") => series.reduce((n, d) => n + d[k], 0);
    const features = (await getSettingsMap(["features"])).features ?? {};
    res.json({
      enabled: Boolean(features.analytics), days,
      totals: { views: sum("views"), visitors: sum("visitors"), prevViews: Number(prev[0]?.views ?? 0), prevVisitors: Number(prev[0]?.visitors ?? 0) },
      series,
      pages: pages.map((p) => ({ path: p.path, views: Number(p.views) })),
      referrers: referrers.map((r) => ({ host: r.host, visits: Number(r.visits) })),
      devices: devices.map((d) => ({ device: d.device, visitors: Number(d.visitors) })),
      locales: locales.map((l) => ({ locale: l.locale, views: Number(l.views) })),
      events: events.map((e) => ({ type: e.type, label: e.label, count: Number(e.count) })),
      searches: searches.map((s) => ({ term: s.label, count: Number(s.count) })),
    });
  }),
);

/** Operational key figures (spec §28 BI) over a period; CSV export with ?format=csv. */
adminReportsRouter.get(
  "/operations",
  requirePermission("reports.view"),
  ah(async (req, res) => {
    const q = parseQuery(z.object({ days: z.coerce.number().int().min(7).max(730).default(90), format: z.enum(["json", "csv"]).default("json") }), req);
    const since = new Date(Date.now() - q.days * 86_400_000);
    const [inquiries, service, response, quotes, rentals, unitDays, holiday, training, devices, monthly] = await Promise.all([
      prisma.inquiry.groupBy({ by: ["type"], _count: true, where: { createdAt: { gte: since }, status: { not: "SPAM" } } }),
      prisma.serviceRequest.groupBy({ by: ["type"], _count: true, where: { createdAt: { gte: since } } }),
      prisma.$queryRaw<{ type: string; first_response_h: number | null; resolution_h: number | null; resolved: bigint }[]>`
        SELECT type::text AS type,
          percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM responded_at - created_at) / 3600) AS first_response_h,
          percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM resolved_at - created_at) / 3600) AS resolution_h,
          count(resolved_at) AS resolved
        FROM service_requests WHERE created_at >= ${since} GROUP BY 1`,
      prisma.$queryRaw<{ sent: bigint; accepted: bigint; declined: bigint; accepted_cents: bigint | null }[]>`
        SELECT count(*) FILTER (WHERE sent_at IS NOT NULL) AS sent,
               count(*) FILTER (WHERE status = 'ACCEPTED') AS accepted,
               count(*) FILTER (WHERE status = 'DECLINED') AS declined,
               sum(total_cents) FILTER (WHERE status = 'ACCEPTED') AS accepted_cents
        FROM quotations WHERE sent_at >= ${since}`,
      prisma.rentalBooking.groupBy({ by: ["status"], _count: true, where: { createdAt: { gte: since } } }),
      // Utilisation: reserved unit-days within the period / available unit-days.
      prisma.$queryRaw<{ reserved_days: number | null; units: bigint }[]>`
        SELECT (SELECT sum(extract(epoch FROM (least(ends_at, now()) - greatest(starts_at, ${since}))) / 86400)
                  FROM equipment_reservations r JOIN inventory_units u ON u.id = r.unit_id
                  WHERE u.purpose = 'RENTAL' AND r.starts_at < now() AND r.ends_at > ${since}) AS reserved_days,
               (SELECT count(*) FROM inventory_units WHERE purpose = 'RENTAL' AND condition <> 'RETIRED') AS units`,
      prisma.holidayRequest.groupBy({ by: ["status"], _count: true, where: { createdAt: { gte: since } } }),
      prisma.$queryRaw<{ bookings: bigint; participants: bigint; certificates: bigint }[]>`
        SELECT (SELECT count(*) FROM training_bookings WHERE created_at >= ${since} AND status <> 'CANCELLED') AS bookings,
               (SELECT count(*) FROM participants p JOIN training_bookings b ON b.id = p.booking_id WHERE b.created_at >= ${since} AND b.status <> 'CANCELLED') AS participants,
               (SELECT count(*) FROM training_certificates WHERE issued_at >= ${since} AND revoked_at IS NULL) AS certificates`,
      prisma.device.groupBy({ by: ["registrationStatus"], _count: true, where: { createdAt: { gte: since } } }),
      prisma.$queryRaw<{ month: Date; inquiries: bigint; service: bigint; quotes_accepted: bigint }[]>`
        SELECT m.month,
          (SELECT count(*) FROM inquiries WHERE date_trunc('month', created_at) = m.month AND status <> 'SPAM') AS inquiries,
          (SELECT count(*) FROM service_requests WHERE date_trunc('month', created_at) = m.month) AS service,
          (SELECT count(*) FROM quotations WHERE status = 'ACCEPTED' AND date_trunc('month', decided_at) = m.month) AS quotes_accepted
        FROM generate_series(date_trunc('month', ${since}::timestamp), date_trunc('month', now()), interval '1 month') AS m(month) ORDER BY 1`,
    ]);
    const qt = quotes[0]!;
    const availableDays = Number(unitDays[0]?.units ?? 0) * q.days;
    const data = {
      days: q.days,
      inquiries: Object.fromEntries(inquiries.map((i) => [i.type, i._count])),
      service: Object.fromEntries(service.map((s) => [s.type, s._count])),
      serviceTimes: response.map((r) => ({ type: r.type, medianFirstResponseHours: r.first_response_h === null ? null : Math.round(r.first_response_h * 10) / 10, medianResolutionHours: r.resolution_h === null ? null : Math.round(r.resolution_h * 10) / 10, resolved: Number(r.resolved) })),
      quotations: { sent: Number(qt.sent), accepted: Number(qt.accepted), declined: Number(qt.declined), acceptedCents: Number(qt.accepted_cents ?? 0), acceptanceRate: Number(qt.sent) ? Math.round((Number(qt.accepted) / Number(qt.sent)) * 1000) / 10 : null },
      rentals: { byStatus: Object.fromEntries(rentals.map((r) => [r.status, r._count])), utilisationPercent: availableDays ? Math.round(((unitDays[0]?.reserved_days ?? 0) / availableDays) * 1000) / 10 : null, rentalUnits: Number(unitDays[0]?.units ?? 0) },
      holiday: Object.fromEntries(holiday.map((h) => [h.status, h._count])),
      training: { bookings: Number(training[0]?.bookings ?? 0), participants: Number(training[0]?.participants ?? 0), certificates: Number(training[0]?.certificates ?? 0) },
      deviceRegistrations: Object.fromEntries(devices.map((d) => [d.registrationStatus, d._count])),
      monthly: monthly.map((m) => ({ month: m.month.toISOString().slice(0, 7), inquiries: Number(m.inquiries), service: Number(m.service), quotesAccepted: Number(m.quotes_accepted) })),
    };
    if (q.format === "csv") {
      const rows = [["month", "inquiries", "service_requests", "quotations_accepted"], ...data.monthly.map((m) => [m.month, m.inquiries, m.service, m.quotesAccepted])];
      res.set("Content-Type", "text/csv; charset=utf-8");
      res.set("Content-Disposition", `attachment; filename="fermeditech-operations-${day(new Date())}.csv"`);
      res.send("﻿" + rows.map((r) => r.join(";")).join("\r\n"));
      return;
    }
    res.json(data);
  }),
);

"use client";
// Dashboard → Monthly progress: requests per month for the four services, for the last 3, 6 or 12 months.
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { GroupedColumnChart, type Series } from "./Charts";
import { Alert, SkeletonRows } from "./ui";

interface Monthly { months: number; items: { month: string; service: number; holiday: number; breakdowns: number; advice: number }[] }

/** Fixed colour order, so a service keeps its colour whatever period is chosen. */
const SERIES: Series[] = [
  { key: "service", label: "Maintenance and repair", colorVar: "--series-1" },
  { key: "holiday", label: "Holiday oxygen", colorVar: "--series-2" },
  { key: "breakdowns", label: "Breakdowns", colorVar: "--series-3" },
  { key: "advice", label: "Tailored advice", colorVar: "--series-4" },
];
const PERIODS = [[3, "3 months"], [6, "6 months"], [12, "1 year"]] as const;

export function MonthlyProgress() {
  const [months, setMonths] = useState(6);
  const [data, setData] = useState<Monthly | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setError("");
    api<Monthly>(`/admin/reports/monthly?months=${months}`).then(setData).catch((e) => setError(errorText(e)));
  }, [months]);

  return (
    <section aria-labelledby="mp-h" style={{ marginBottom: 24 }}>
      <div className="toolbar" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h2 id="mp-h" style={{ fontSize: "1.25rem", margin: 0 }}>Monthly progress</h2>
        <div className="segmented" role="group" aria-label="Period">
          {PERIODS.map(([m, label]) => (
            <button key={m} type="button" aria-pressed={months === m} onClick={() => setMonths(m)}>{label}</button>
          ))}
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="card">
        {!data || data.months !== months ? <SkeletonRows rows={6} /> : (
          <GroupedColumnChart
            title={`Requests per month, last ${months === 12 ? "12 months" : `${months} months`}`}
            series={SERIES}
            data={data.items.map((r) => {
              const d = new Date(`${r.month}-01T12:00:00Z`);
              return {
                label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
                short: d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }),
                values: { service: r.service, holiday: r.holiday, breakdowns: r.breakdowns, advice: r.advice },
              };
            })}
          />
        )}
      </div>
    </section>
  );
}

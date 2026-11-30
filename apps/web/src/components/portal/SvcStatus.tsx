"use client";
import { useT } from "@/lib/portal-i18n";

const TONE: Record<string, string> = {
  SUBMITTED: "info", UNDER_REVIEW: "info", ASSESSED: "info", QUOTATION: "warning", CUSTOMER_APPROVAL: "warning", SCHEDULED: "info", RESCHEDULED: "warning",
  TECHNICIAN_ASSIGNED: "info", DISPATCHED: "warning", ON_SITE: "warning", IN_PROGRESS: "warning", QUALITY_CHECK: "info", ESCALATED: "warning",
  REPLACEMENT_ALLOCATED: "info", COMPLETED: "success", RESOLVED: "success", CLOSED: "neutral", REOPENED: "warning", CANCELLED: "neutral",
};
export function SvcStatus({ status }: { status: string }) {
  const t = useT();
  return <span className={`badge badge-${TONE[status] ?? "neutral"}`}>{t(`svc.status.${status}` as never)}</span>;
}

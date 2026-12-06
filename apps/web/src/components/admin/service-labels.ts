// Admin labels for service requests and breakdowns.
export const SERVICE_TYPE_LABEL: Record<string, string> = { MAINTENANCE: "Maintenance", REPAIR: "Repair", BREAKDOWN: "Breakdown", INSTALLATION: "Installation", INSPECTION: "Inspection" };
export const SERVICE_STATUS_LABEL: Record<string, string> = {
  SUBMITTED: "Submitted", UNDER_REVIEW: "Under review", QUOTATION: "Quotation", CUSTOMER_APPROVAL: "Customer approval", SCHEDULED: "Scheduled",
  RESCHEDULED: "Rescheduling", TECHNICIAN_ASSIGNED: "Technician assigned", IN_PROGRESS: "In progress", QUALITY_CHECK: "Quality check",
  COMPLETED: "Completed", CLOSED: "Closed", REOPENED: "Reopened", CANCELLED: "Cancelled",
  ASSESSED: "Assessed", DISPATCHED: "Dispatched", ON_SITE: "On site", REPLACEMENT_ALLOCATED: "Replacement allocated", ESCALATED: "Escalated", RESOLVED: "Resolved",
};
export const SERVICE_STATUS_TONE: Record<string, string> = {
  // The seven current statuses each have their own colour; the others are older statuses kept for the history.
  SUBMITTED: "info", UNDER_REVIEW: "violet", ASSESSED: "info", QUOTATION: "warning", CUSTOMER_APPROVAL: "warning", SCHEDULED: "blue", RESCHEDULED: "warning",
  TECHNICIAN_ASSIGNED: "info", DISPATCHED: "warning", ON_SITE: "warning", IN_PROGRESS: "warning", QUALITY_CHECK: "warning", ESCALATED: "danger",
  REPLACEMENT_ALLOCATED: "info", COMPLETED: "success", RESOLVED: "success", CLOSED: "neutral", REOPENED: "warning", CANCELLED: "danger",
};
export const PRIORITY_TONE: Record<string, string> = { LOW: "neutral", NORMAL: "neutral", HIGH: "warning", URGENT: "danger" };
export const eur = (cents: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(cents / 100);

// Admin labels for service requests and breakdowns.
export const SERVICE_TYPE_LABEL: Record<string, string> = { MAINTENANCE: "Maintenance", REPAIR: "Repair", BREAKDOWN: "Breakdown", INSTALLATION: "Installation", INSPECTION: "Inspection" };
export const SERVICE_STATUS_LABEL: Record<string, string> = {
  SUBMITTED: "Submitted", UNDER_REVIEW: "Under review", QUOTATION: "Quotation", CUSTOMER_APPROVAL: "Customer approval", SCHEDULED: "Scheduled",
  RESCHEDULED: "Rescheduling", TECHNICIAN_ASSIGNED: "Technician assigned", IN_PROGRESS: "In progress", QUALITY_CHECK: "Quality check",
  COMPLETED: "Completed", CLOSED: "Closed", REOPENED: "Reopened", CANCELLED: "Cancelled",
  ASSESSED: "Assessed", DISPATCHED: "Dispatched", ON_SITE: "On site", REPLACEMENT_ALLOCATED: "Replacement allocated", ESCALATED: "Escalated", RESOLVED: "Resolved",
};
export const SERVICE_STATUS_TONE: Record<string, string> = {
  SUBMITTED: "info", UNDER_REVIEW: "info", ASSESSED: "info", QUOTATION: "warning", CUSTOMER_APPROVAL: "warning", SCHEDULED: "info", RESCHEDULED: "warning",
  TECHNICIAN_ASSIGNED: "info", DISPATCHED: "warning", ON_SITE: "warning", IN_PROGRESS: "warning", QUALITY_CHECK: "warning", ESCALATED: "danger",
  REPLACEMENT_ALLOCATED: "info", COMPLETED: "success", RESOLVED: "success", CLOSED: "neutral", REOPENED: "warning", CANCELLED: "neutral",
};
export const PRIORITY_TONE: Record<string, string> = { LOW: "neutral", NORMAL: "neutral", HIGH: "warning", URGENT: "danger" };
/** Button text per target status. */
export const SERVICE_ACTION: Record<string, string> = {
  UNDER_REVIEW: "Start review", ASSESSED: "Mark assessed", QUOTATION: "Needs a quotation", CUSTOMER_APPROVAL: "Waiting for customer approval",
  SCHEDULED: "Mark scheduled", RESCHEDULED: "Reschedule", TECHNICIAN_ASSIGNED: "Confirm technician", IN_PROGRESS: "Start work", QUALITY_CHECK: "Send to quality check",
  COMPLETED: "Approve & complete", CLOSED: "Close", REOPENED: "Reopen", CANCELLED: "Cancel request", DISPATCHED: "Dispatch technician", ON_SITE: "Technician on site",
  REPLACEMENT_ALLOCATED: "Allocate replacement unit", ESCALATED: "Escalate", RESOLVED: "Mark resolved",
};
export const eur = (cents: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(cents / 100);

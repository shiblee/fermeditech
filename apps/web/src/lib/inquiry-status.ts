// Inquiry statuses (contact form messages), shared by the admin list and detail pages.
export const INQUIRY_STATUSES = ["NEW", "RESOLVED", "CLOSED", "SPAM", "INVALID"] as const;
export const INQUIRY_STATUS_LABEL: Record<string, string> = { NEW: "New", RESOLVED: "Resolved", CLOSED: "Closed", SPAM: "Spam", INVALID: "Invalid" };
export const INQUIRY_STATUS_TONE: Record<string, string> = { NEW: "info", RESOLVED: "success", CLOSED: "neutral", SPAM: "danger", INVALID: "warning" };
/** Statuses from before the inquiry section was simplified; they can still appear in the status history. */
export const LEGACY_STATUS_LABEL: Record<string, string> = { IN_PROGRESS: "In progress", AWAITING_CUSTOMER: "Awaiting customer", CONVERTED: "Converted" };
export const statusLabel = (s: string) => INQUIRY_STATUS_LABEL[s] ?? LEGACY_STATUS_LABEL[s] ?? s;

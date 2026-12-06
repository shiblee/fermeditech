// Workflow state machines (docs/07 §2). The API rejects any transition that is
// not listed here. Phase 2 uses `publication`; operational workflows are
// defined now so later phases share one definition.

export interface Workflow {
  initial: string;
  transitions: Record<string, readonly string[]>;
  /** Permission action required for a transition; default "transition". */
  permission?: Partial<Record<string, string>>;
}

/** The statuses an admin can set on a service request or breakdown, in their usual order. */
export const SERVICE_STATUSES = ["SUBMITTED", "UNDER_REVIEW", "SCHEDULED", "IN_PROGRESS", "COMPLETED", "CLOSED", "CANCELLED"] as const;
/** Holiday oxygen requests use the same statuses (one admin workflow for service, breakdowns and holiday). */
export const HOLIDAY_STATUSES = SERVICE_STATUSES;
const SERVICE_FREE = Object.fromEntries(SERVICE_STATUSES.map((s) => [s, SERVICE_STATUSES.filter((x) => x !== s)])) as unknown as Record<(typeof SERVICE_STATUSES)[number], readonly string[]>;

export const WORKFLOWS = {
  publication: {
    initial: "DRAFT",
    transitions: {
      DRAFT: ["IN_REVIEW", "SCHEDULED", "PUBLISHED", "ARCHIVED"],
      IN_REVIEW: ["DRAFT", "SCHEDULED", "PUBLISHED"],
      SCHEDULED: ["DRAFT", "PUBLISHED"],
      PUBLISHED: ["DRAFT", "ARCHIVED"],
      ARCHIVED: ["DRAFT"],
    },
    permission: { PUBLISHED: "publish", SCHEDULED: "publish", ARCHIVED: "archive" },
  },
  // Service requests and breakdowns: one simple set of statuses, freely chosen by an admin.
  serviceRequest: { initial: "SUBMITTED", transitions: SERVICE_FREE },
  breakdown: { initial: "SUBMITTED", transitions: SERVICE_FREE },
  // Holiday oxygen requests use the same simple statuses as service requests.
  holiday: { initial: "SUBMITTED", transitions: SERVICE_FREE },
  // Contact-form inquiries: one status, freely changed by an admin.
  inquiry: {
    initial: "NEW",
    transitions: {
      NEW: ["RESOLVED", "CLOSED", "SPAM", "INVALID"],
      RESOLVED: ["NEW", "CLOSED", "SPAM", "INVALID"],
      CLOSED: ["NEW", "RESOLVED", "SPAM", "INVALID"],
      SPAM: ["NEW", "RESOLVED", "CLOSED", "INVALID"],
      INVALID: ["NEW", "RESOLVED", "CLOSED", "SPAM"],
    },
  },
} as const satisfies Record<string, Workflow>;

export type WorkflowName = keyof typeof WORKFLOWS;

export function canTransition(name: WorkflowName, from: string, to: string): boolean {
  const wf: Workflow = WORKFLOWS[name];
  return (wf.transitions[from] ?? []).includes(to);
}

export function transitionPermission(name: WorkflowName, to: string): string {
  const wf: Workflow = WORKFLOWS[name];
  return wf.permission?.[to] ?? "transition";
}

/** Serial numbers are compared case-insensitively and without spaces, dashes, dots or slashes. */
export function normalizeSerial(serial: string): string {
  return serial.toUpperCase().replace(/[\s\-./]/g, "");
}

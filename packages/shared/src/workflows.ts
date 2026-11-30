// Workflow state machines (docs/07 §2). The API rejects any transition that is
// not listed here. Phase 2 uses `publication`; operational workflows are
// defined now so later phases share one definition.

export interface Workflow {
  initial: string;
  transitions: Record<string, readonly string[]>;
  /** Permission action required for a transition; default "transition". */
  permission?: Partial<Record<string, string>>;
}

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
  serviceRequest: {
    initial: "SUBMITTED",
    transitions: {
      SUBMITTED: ["UNDER_REVIEW", "CANCELLED"],
      UNDER_REVIEW: ["QUOTATION", "SCHEDULED", "CANCELLED"],
      QUOTATION: ["CUSTOMER_APPROVAL", "CANCELLED"],
      CUSTOMER_APPROVAL: ["SCHEDULED", "CANCELLED"],
      SCHEDULED: ["TECHNICIAN_ASSIGNED", "RESCHEDULED", "CANCELLED"],
      RESCHEDULED: ["SCHEDULED", "CANCELLED"],
      TECHNICIAN_ASSIGNED: ["IN_PROGRESS", "RESCHEDULED", "CANCELLED"],
      IN_PROGRESS: ["QUALITY_CHECK"],
      QUALITY_CHECK: ["COMPLETED", "IN_PROGRESS"],
      COMPLETED: ["CLOSED"],
      CLOSED: ["REOPENED"],
      REOPENED: ["UNDER_REVIEW"],
      CANCELLED: ["REOPENED"],
    },
    permission: { QUALITY_CHECK: "transition", COMPLETED: "approve", REOPENED: "approve" },
  },
  breakdown: {
    initial: "SUBMITTED",
    transitions: {
      SUBMITTED: ["ASSESSED", "CANCELLED"],
      ASSESSED: ["DISPATCHED", "REPLACEMENT_ALLOCATED", "ESCALATED", "RESOLVED", "CANCELLED"],
      ESCALATED: ["DISPATCHED", "REPLACEMENT_ALLOCATED"],
      REPLACEMENT_ALLOCATED: ["DISPATCHED"],
      DISPATCHED: ["ON_SITE", "ESCALATED"],
      ON_SITE: ["RESOLVED", "ESCALATED"],
      RESOLVED: ["CLOSED"],
      CLOSED: [],
      CANCELLED: [],
    },
  },
  holiday: {
    initial: "SUBMITTED",
    transitions: {
      SUBMITTED: ["REQUIREMENTS_REVIEW", "DECLINED", "CANCELLED"],
      REQUIREMENTS_REVIEW: ["AVAILABILITY_CONFIRMED", "DECLINED", "CANCELLED"],
      AVAILABILITY_CONFIRMED: ["QUOTATION", "CANCELLED"],
      QUOTATION: ["ACCEPTED", "DECLINED", "CANCELLED"],
      ACCEPTED: ["EQUIPMENT_RESERVED", "CANCELLED"],
      EQUIPMENT_RESERVED: ["DELIVERY_SCHEDULED", "CANCELLED"],
      DELIVERY_SCHEDULED: ["DELIVERED", "CANCELLED"],
      DELIVERED: ["COLLECTION"],
      COLLECTION: ["COMPLETED"],
      COMPLETED: [],
      DECLINED: [],
      CANCELLED: [],
    },
  },
  deviceRegistration: {
    initial: "SUBMITTED",
    transitions: {
      SUBMITTED: ["VERIFICATION_PENDING", "REJECTED"],
      VERIFICATION_PENDING: ["APPROVED", "CORRECTION_REQUESTED", "REJECTED"],
      CORRECTION_REQUESTED: ["SUBMITTED"],
      APPROVED: [],
      REJECTED: [],
    },
    permission: { APPROVED: "approve", REJECTED: "approve" },
  },
  /** Operational lifecycle of an approved customer device (registration has its own workflow). */
  deviceOperational: {
    initial: "REGISTERED",
    transitions: {
      REGISTERED: ["ACTIVE", "ARCHIVED"],
      ACTIVE: ["UNAVAILABLE", "RETIRED"],
      UNAVAILABLE: ["ACTIVE", "RETIRED"],
      RETIRED: ["ARCHIVED", "ACTIVE"],
      ARCHIVED: [],
    },
    permission: { ARCHIVED: "archive" },
  },
  rental: {
    initial: "REQUESTED",
    transitions: {
      // Direct confirmation (no quotation) for phone bookings and customers with agreed rates.
      REQUESTED: ["QUOTED", "CONFIRMED", "CANCELLED"],
      QUOTED: ["CONFIRMED", "CANCELLED"],
      CONFIRMED: ["OUT", "EXTENDED", "CANCELLED"],
      OUT: ["RETURNED", "EXTENDED"],
      EXTENDED: ["OUT", "RETURNED"],
      RETURNED: ["INSPECTED"],
      INSPECTED: ["CLOSED", "DAMAGE_REPORTED"],
      DAMAGE_REPORTED: ["CLOSED"],
      CLOSED: [],
      CANCELLED: [],
    },
  },
  /** Training bookings: a full session puts new bookings on the waiting list. */
  trainingBooking: {
    initial: "REQUESTED",
    transitions: {
      REQUESTED: ["CONFIRMED", "WAITLISTED", "CANCELLED"],
      WAITLISTED: ["CONFIRMED", "CANCELLED"],
      CONFIRMED: ["COMPLETED", "CANCELLED"],
      COMPLETED: [],
      CANCELLED: [],
    },
  },
  quotation: {
    initial: "DRAFT",
    transitions: {
      DRAFT: ["PENDING_APPROVAL"],
      PENDING_APPROVAL: ["SENT", "DRAFT"],
      SENT: ["ACCEPTED", "DECLINED", "EXPIRED", "REVISED"],
      REVISED: ["PENDING_APPROVAL"],
      ACCEPTED: [],
      DECLINED: [],
      EXPIRED: [],
    },
    permission: { SENT: "approve" },
  },
  inquiry: {
    initial: "NEW",
    transitions: {
      NEW: ["IN_PROGRESS", "SPAM", "CLOSED"],
      IN_PROGRESS: ["AWAITING_CUSTOMER", "RESOLVED", "CONVERTED"],
      AWAITING_CUSTOMER: ["IN_PROGRESS", "RESOLVED", "CLOSED"],
      RESOLVED: ["CLOSED", "IN_PROGRESS"],
      CONVERTED: ["CLOSED"],
      CLOSED: ["IN_PROGRESS"],
      SPAM: ["NEW"],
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

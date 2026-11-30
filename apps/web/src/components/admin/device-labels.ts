// Admin-side labels and badge tones for device statuses.
export const REG_LABEL: Record<string, string> = { SUBMITTED: "Submitted", VERIFICATION_PENDING: "Verifying", CORRECTION_REQUESTED: "Correction requested", APPROVED: "Approved", REJECTED: "Rejected" };
export const OPS_LABEL: Record<string, string> = { REGISTERED: "Registered", ACTIVE: "Active", UNAVAILABLE: "Unavailable", RETIRED: "Retired", ARCHIVED: "Archived" };
export const MNT_LABEL: Record<string, string> = { OK: "OK", MAINTENANCE_DUE: "Maintenance due", UNDER_MAINTENANCE: "Under maintenance", UNDER_REPAIR: "Under repair" };
export const TONE: Record<string, string> = {
  SUBMITTED: "info", VERIFICATION_PENDING: "info", CORRECTION_REQUESTED: "warning", APPROVED: "success", REJECTED: "danger",
  REGISTERED: "neutral", ACTIVE: "success", UNAVAILABLE: "warning", RETIRED: "neutral", ARCHIVED: "neutral",
  OK: "success", MAINTENANCE_DUE: "warning", UNDER_MAINTENANCE: "info", UNDER_REPAIR: "danger",
};
export const OWNERSHIP_LABEL: Record<string, string> = { OWNED: "Owned", RENTED: "Rented", LEASED: "Leased", LOANED: "On loan" };
export const ORG_TYPE_LABEL: Record<string, string> = { HOSPITAL: "Hospital", CLINIC: "Clinic", NURSING_HOME: "Nursing home", HOME_CARE: "Home care", PHARMACY: "Pharmacy", OTHER: "Other" };

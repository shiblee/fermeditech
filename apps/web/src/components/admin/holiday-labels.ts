// Admin labels for holiday oxygen requests. They use the same statuses (and colours) as service requests;
// the older holiday statuses are kept so that the status history of earlier requests still reads well.
import { SERVICE_STATUS_LABEL, SERVICE_STATUS_TONE } from "./service-labels";

const OLD_LABEL: Record<string, string> = { REQUIREMENTS_REVIEW: "Requirements review", AVAILABILITY_CONFIRMED: "Availability confirmed", QUOTATION: "Quotation sent", ACCEPTED: "Accepted", EQUIPMENT_RESERVED: "Equipment reserved", DELIVERY_SCHEDULED: "Delivery scheduled", DELIVERED: "Delivered", COLLECTION: "Collection planned", DECLINED: "Declined" };
const OLD_TONE: Record<string, string> = { REQUIREMENTS_REVIEW: "info", AVAILABILITY_CONFIRMED: "info", QUOTATION: "warning", ACCEPTED: "success", EQUIPMENT_RESERVED: "info", DELIVERY_SCHEDULED: "info", DELIVERED: "success", COLLECTION: "warning", DECLINED: "danger" };
export const HOLIDAY_STATUS_LABEL: Record<string, string> = { ...OLD_LABEL, ...SERVICE_STATUS_LABEL };
export const HOLIDAY_STATUS_TONE: Record<string, string> = { ...OLD_TONE, ...SERVICE_STATUS_TONE };
export const country = (c: string | null) => (c ? new Intl.DisplayNames(["en"], { type: "region" }).of(c) ?? c : "");
/** "City, Country", whichever is known; the website form no longer asks for either. */
export const place = (city: string, c: string | null) => [city, country(c)].filter(Boolean).join(", ") || "Destination not given";

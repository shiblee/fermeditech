// The person who sent a request. Every request (inquiry, service, holiday, unit assignment) keeps its own copy
// of the sender's details; there are no customer accounts or shared contact records (D48).

export interface ContactFields { contactName: string; contactEmail: string | null; contactPhone?: string | null }

/** The sender as the admin API returns it: { name, email, phone }. */
export const contactOf = (r: ContactFields) => ({ name: r.contactName, email: r.contactEmail ?? "", phone: r.contactPhone ?? null });

/** Search conditions on the sender's name and e-mail address. */
export const contactSearch = (q: string) => [
  { contactName: { contains: q, mode: "insensitive" as const } },
  { contactEmail: { contains: q, mode: "insensitive" as const } },
];

/** Salutation for e-mails: the sender's name, unless only the e-mail address is known. */
export const greetingName = (r: ContactFields) => (r.contactName && r.contactName !== r.contactEmail ? r.contactName : "");

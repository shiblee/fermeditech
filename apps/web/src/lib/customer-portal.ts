"use client";
// Customer portal (/customer): texts in Dutch and English, chosen by the visitor's website language (ft_lang cookie).

export type PortalLang = "nl" | "en";

export function portalLang(): PortalLang {
  return typeof document !== "undefined" && /(?:^|;\s*)ft_lang=en/.test(document.cookie) ? "en" : "nl";
}

/** Switches the language (the same cookie the website uses) and reloads the page. */
export function setPortalLang(lang: PortalLang) {
  document.cookie = `ft_lang=${lang}; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  location.reload();
}

const T = {
  portal: ["Klantenportaal", "Customer portal"],
  navDashboard: ["Overzicht", "Overview"],
  navLocations: ["Vestigingen", "Branches"],
  navContact: ["Contact", "Contact"],
  navAccount: ["Account", "Account"],
  signOut: ["Uitloggen", "Sign out"],
  signOutTitle: ["Uitloggen?", "Sign out?"],
  signOutMessage: ["Weet u zeker dat u wilt uitloggen? Om weer in te loggen heeft u uw e-mailadres en wachtwoord nodig.", "Are you sure you want to sign out? You will need your e-mail address and password to sign in again."],
  cancel: ["Annuleren", "Cancel"],
  language: ["Taal", "Language"],
  welcome: ["Welkom, {name}", "Welcome, {name}"],
  branchOnly: ["U ziet de gegevens van vestiging {name}.", "You see the data of branch {name}."],
  repairsPerBrand: ["Reparaties per merk", "Repairs per brand"],
  devices: ["apparaten", "devices"],
  totalJobs: ["Reparatierondes", "Repair rounds"],
  totalDevices: ["Gerepareerde apparaten", "Repaired devices"],
  inProgress: ["In behandeling", "In progress"],
  openInvoices: ["Openstaande facturen", "Open invoices"],
  jobs: ["Reparaties", "Repairs"],
  search: ["Zoeken", "Search"],
  searchPlaceholder: ["Vestiging, ordernummer, contactpersoon…", "Branch, order number, contact…"],
  searchPlaceholderPersonal: ["Ordernummer, contactpersoon, merk…", "Order number, contact, brand…"],
  allBranches: ["Alle vestigingen", "All branches"],
  allInvoices: ["Alle facturen", "All invoices"],
  branch: ["Vestiging", "Branch"],
  pickupDate: ["Ophaaldatum", "Pickup date"],
  deliveryDate: ["Leveringsdatum", "Delivery date"],
  quantity: ["Aantal", "Quantity"],
  contactPerson: ["Contactpersoon", "Contact person"],
  invoice: ["Factuur", "Invoice"],
  status: ["Status", "Status"],
  details: ["Details", "Details"],
  view: ["Bekijken", "View"],
  noJobs: ["Nog geen reparaties", "No repairs yet"],
  noJobsText: ["Zodra Fermeditech apparatuur van u ophaalt voor reparatie, ziet u dat hier.", "As soon as Fermeditech collects equipment of yours for repair, you will see it here."],
  noMatch: ["Geen reparaties gevonden met deze filters.", "No repairs match these filters."],
  "invoice.NONE": ["Nog geen factuur", "No invoice yet"],
  "invoice.OPEN": ["Openstaand", "Open"],
  "invoice.PAID": ["Voldaan", "Paid"],
  "status.PLANNED": ["Gepland", "Planned"],
  "status.PICKED_UP": ["Opgehaald", "Picked up"],
  "status.IN_REPAIR": ["In reparatie", "In repair"],
  "status.DELIVERED": ["Geleverd", "Delivered"],
  unknown: ["Niet bekend", "Unknown"],
  back: ["Terug naar het overzicht", "Back to the overview"],
  orderNumber: ["Ordernummer", "Order number"],
  phone: ["Telefoon", "Phone"],
  email: ["E-mail", "E-mail"],
  facilityManager: ["Facilitair manager", "Facility manager"],
  address: ["Adres", "Address"],
  postalCity: ["Postcode en plaats", "Postal code and city"],
  company: ["Bedrijf", "Company"],
  tabRepairs: ["Reparaties", "Repairs"],
  tabLoans: ["Bruikleen product(en)", "Loan equipment"],
  serialNumber: ["Serienummer", "Serial number"],
  runningHours: ["Draaiuren", "Running hours"],
  workPerformed: ["Werkzaamheden", "Work performed"],
  noDevices: ["Er zijn nog geen apparaten aan deze reparatie toegevoegd.", "No devices have been added to this repair yet."],
  workOrder: ["Werkbon", "Work order"],
  downloadWorkOrder: ["Download werkbon", "Download work order"],
  downloadInvoice: ["Download factuur", "Download invoice"],
  invoices: ["Facturen", "Invoices"],
  costsTitle: ["Kosten en facturen", "Costs and invoices"],
  cost: ["Kosten (excl. btw)", "Cost (excl. VAT)"],
  subtotal: ["Subtotaal (excl. btw)", "Subtotal (excl. VAT)"],
  vat: ["Btw 21%", "VAT 21%"],
  total: ["Totaal (incl. btw)", "Total (incl. VAT)"],
  noCosts: ["Nog geen kosten bekend.", "No costs yet."],
  repairInvoice: ["Factuur reparatie (PDF)", "Repair invoice (PDF)"],
  loanInvoice: ["Factuur leenapparatuur (PDF)", "Loan equipment invoice (PDF)"],
  notAvailable: ["Nog niet beschikbaar", "Not available yet"],
  noLoans: ["Voor deze reparatie is geen apparatuur in bruikleen geleverd.", "No loan equipment was supplied for this repair."],
  loanTerms: ["Bruikleenvoorwaarden", "Loan terms"],
  downloadLoanTerms: ["Download bruikleenvoorwaarden", "Download the loan terms"],
  deliveredOn: ["Geleverd op", "Delivered on"],
  returnedOn: ["Retour op", "Returned on"],
  notReturned: ["Nog niet retour", "Not returned yet"],
  notes: ["Opmerkingen", "Remarks"],
  product: ["Product", "Product"],
  date: ["Datum", "Date"],
  repairsAt: ["Reparatie-overzicht {name}", "Repair overview {name}"],
  noRepairsHere: ["Nog geen reparaties bij deze vestiging.", "No repairs at this branch yet."],
  repairs: ["reparaties", "repairs"],
  overview: ["Reparatie-overzicht", "Repair overview"],
  contactTitle: ["Contact met Fermeditech", "Contact Fermeditech"],
  contactIntro: ["Vragen over een reparatie, een factuur of bruikleenapparatuur? Neem contact met ons op en vermeld het ordernummer.", "Questions about a repair, an invoice or loan equipment? Contact us and mention the order number."],
  customerService: ["Klantenservice", "Customer service"],
  emergency: ["Storingsdienst (24/7)", "Breakdown service (24/7)"],
  yourBranches: ["Uw contactpersonen per vestiging", "Your contacts per branch"],
  accountTitle: ["Account", "Account"],
  yourDetails: ["Uw gegevens", "Your details"],
  organization: ["Organisatie", "Organisation"],
  name: ["Naam", "Name"],
  signInEmail: ["Inlog e-mailadres", "Sign-in e-mail"],
  changeDetails: ["Wilt u uw gegevens of e-mailadres wijzigen? Neem contact op met Fermeditech.", "To change your details or e-mail address, contact Fermeditech."],
  changePassword: ["Wachtwoord wijzigen", "Change password"],
  currentPassword: ["Huidig wachtwoord", "Current password"],
  newPassword: ["Nieuw wachtwoord", "New password"],
  passwordHint: ["Minstens 12 tekens, met een kleine letter, een hoofdletter, een cijfer en een speciaal teken.", "At least 12 characters, with a lowercase letter, a capital letter, a number and a special character."],
  saving: ["Bezig met opslaan…", "Saving…"],
  passwordChanged: ["Uw wachtwoord is gewijzigd.", "Your password has been changed."],
  notFound: ["Niet gevonden", "Not found"],
  sortBy: ["Sorteer op {col}", "Sort by {col}"],
  changeStatus: ["Status van deze reparatie", "Status of this repair"],
  statusSaved: ["Status opgeslagen. Fermeditech is op de hoogte gebracht.", "Status saved. Fermeditech has been notified."],
} as const satisfies Record<string, readonly [string, string]>;

export type PortalKey = keyof typeof T;

export function pt(lang: PortalLang, key: PortalKey, vars?: Record<string, string | number>): string {
  let s: string = T[key][lang === "en" ? 1 : 0];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** 2026-05-20 → 20-05-2026 (the format the customers know from the old portal). */
export function fmtDay(d: string | null | undefined): string {
  if (!d) return "—";
  const [y, m, day] = d.slice(0, 10).split("-");
  return `${day}-${m}-${y}`;
}

export const INVOICE_TONE: Record<string, string> = { NONE: "badge-neutral", OPEN: "badge-warning", PAID: "badge-success" };
export const STATUS_TONE: Record<string, string> = { PLANNED: "badge-neutral", PICKED_UP: "badge-info", IN_REPAIR: "badge-warning", DELIVERED: "badge-success" };

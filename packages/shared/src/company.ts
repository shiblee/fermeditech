// Fixed company details: not an admin setting (decision D41). Used by the website (header, footer, contact
// details, map, structured data), e-mails and PDFs. Fill in kvkNumber and vatNumber when the client supplies
// them (open question Q4); the footer shows them only when filled in.
export const COMPANY = {
  name: "Fermeditech",
  legalName: "Fermeditech B.V.",
  kvkNumber: "",
  vatNumber: "",
  address: { street: "Antennestraat 72", postalCode: "1322 AS", city: "Almere", country: "NL" },
  /** Visiting address (OpenStreetMap Nominatim, house-level match). */
  location: { lat: 52.3509185, lng: 5.1851356, zoom: 16 },
} as const;

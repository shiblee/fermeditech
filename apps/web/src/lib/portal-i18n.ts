"use client";
// Customer portal interface strings (NL default, EN). The language follows the signed-in user's
// preference, else the language the visitor last browsed the website in (ft_lang cookie).
import { createContext, useContext } from "react";

export type PortalLang = "nl" | "en";

const D = {
  // Shell & navigation
  "nav.overview": ["Overzicht", "Overview"],
  "nav.devices": ["Mijn apparaten", "My devices"],
  "nav.organizations": ["Organisatie", "Organization"],
  "nav.notifications": ["Meldingen", "Notifications"],
  "nav.profile": ["Mijn gegevens", "My details"],
  "nav.website": ["Naar de website", "Go to the website"],
  "nav.signOut": ["Uitloggen", "Sign out"],
  "nav.menu": ["Menu", "Menu"],
  "portal.name": ["Klantportaal", "Customer portal"],
  "common.loading": ["Laden…", "Loading…"],
  "common.save": ["Opslaan", "Save"],
  "common.saving": ["Opslaan…", "Saving…"],
  "common.saved": ["Opgeslagen", "Saved"],
  "common.cancel": ["Annuleren", "Cancel"],
  "common.back": ["Terug", "Back"],
  "common.edit": ["Wijzigen", "Edit"],
  "common.delete": ["Verwijderen", "Delete"],
  "common.add": ["Toevoegen", "Add"],
  "common.search": ["Zoeken", "Search"],
  "common.all": ["Alle", "All"],
  "common.optional": ["optioneel", "optional"],
  "common.none": ["—", "—"],
  "common.yes": ["Ja", "Yes"],
  "common.no": ["Nee", "No"],
  "common.close": ["Sluiten", "Close"],
  "common.previous": ["Vorige", "Previous"],
  "common.next": ["Volgende", "Next"],
  "common.page": ["Pagina {page} van {count}", "Page {page} of {count}"],
  "common.language": ["Taal", "Language"],
  "common.emergency": ["24/7 storingsdienst", "24/7 breakdown service"],
  "common.customerService": ["Klantenservice", "Customer service"],

  // Auth
  "auth.signIn": ["Inloggen", "Sign in"],
  "auth.signingIn": ["Inloggen…", "Signing in…"],
  "auth.signInIntro": ["Log in om uw apparaten, onderhoudsdata en meldingen te bekijken.", "Sign in to see your devices, maintenance dates and notifications."],
  "auth.email": ["E-mailadres", "E-mail address"],
  "auth.password": ["Wachtwoord", "Password"],
  "auth.newPassword": ["Nieuw wachtwoord", "New password"],
  "auth.currentPassword": ["Huidig wachtwoord", "Current password"],
  "auth.passwordHint": ["Minimaal 12 tekens, met letters en minimaal één cijfer.", "At least 12 characters, with letters and at least one number."],
  "auth.forgot": ["Wachtwoord vergeten?", "Forgot your password?"],
  "auth.noAccount": ["Nog geen account?", "No account yet?"],
  "auth.createAccount": ["Account aanmaken", "Create an account"],
  "auth.haveAccount": ["Heeft u al een account?", "Already have an account?"],
  "auth.register": ["Account aanmaken", "Create account"],
  "auth.registering": ["Account aanmaken…", "Creating account…"],
  "auth.registerIntro": ["Registreer uw apparatuur, ontvang onderhoudsherinneringen en bekijk de status van uw apparaten.", "Register your equipment, receive maintenance reminders and see the status of your devices."],
  "auth.firstName": ["Voornaam", "First name"],
  "auth.lastName": ["Achternaam", "Last name"],
  "auth.phone": ["Telefoonnummer", "Phone number"],
  "auth.privacy": ["Ik heb de privacyverklaring gelezen en ga akkoord met de verwerking van mijn gegevens voor dit account.", "I have read the privacy statement and agree to the processing of my data for this account."],
  "auth.marketing": ["Stuur mij af en toe nieuws over producten en diensten (optioneel).", "Occasionally send me news about products and services (optional)."],
  "auth.checkEmailTitle": ["Controleer uw e-mail", "Check your e-mail"],
  "auth.checkEmail": ["Als dit e-mailadres nog niet geregistreerd is, hebben we een bevestigingslink gestuurd naar {email}. De link is 48 uur geldig.", "If this address is not registered yet, we have sent a confirmation link to {email}. The link is valid for 48 hours."],
  "auth.verifying": ["Uw e-mailadres wordt bevestigd…", "Confirming your e-mail address…"],
  "auth.verified": ["Uw e-mailadres is bevestigd. U kunt nu inloggen.", "Your e-mail address is confirmed. You can now sign in."],
  "auth.verifyPendingTitle": ["Bevestig uw e-mailadres", "Confirm your e-mail address"],
  "auth.verifyPending": ["We hebben een bevestigingslink gestuurd naar {email}. Klik op de link om het portaal te openen.", "We sent a confirmation link to {email}. Follow the link to open the portal."],
  "auth.resend": ["Nieuwe link sturen", "Send a new link"],
  "auth.resent": ["Er is een nieuwe link verstuurd.", "A new link has been sent."],
  "auth.forgotTitle": ["Wachtwoord vergeten", "Forgot password"],
  "auth.forgotIntro": ["Vul uw e-mailadres in. Als er een account bestaat, ontvangt u een link om een nieuw wachtwoord in te stellen.", "Enter your e-mail address. If an account exists, you will receive a link to set a new password."],
  "auth.sendLink": ["Link versturen", "Send link"],
  "auth.forgotSent": ["Als er een account bij dit e-mailadres hoort, is er een link verstuurd. De link is 1 uur geldig.", "If an account belongs to this address, a link has been sent. The link is valid for 1 hour."],
  "auth.resetTitle": ["Nieuw wachtwoord instellen", "Set a new password"],
  "auth.resetDone": ["Uw wachtwoord is gewijzigd. Log in met uw nieuwe wachtwoord.", "Your password has been changed. Sign in with your new password."],
  "auth.toLogin": ["Naar inloggen", "Go to sign in"],
  "auth.inviteTitle": ["Uitnodiging accepteren", "Accept invitation"],
  "auth.inviteIntro": ["U bent uitgenodigd voor het portaal van {orgs}. Kies een wachtwoord om uw account te activeren.", "You have been invited to the portal of {orgs}. Choose a password to activate your account."],
  "auth.accept": ["Account activeren", "Activate account"],
  "auth.missingToken": ["Deze link is onvolledig. Gebruik de link uit de e-mail.", "This link is incomplete. Use the link from the e-mail."],
  "auth.staffNotice": ["U bent ingelogd met een medewerkersaccount. Gebruik het beheerpaneel.", "You are signed in with a staff account. Please use the admin panel."],
  "auth.closed": ["Online registratie is nog niet geopend. Neem contact op met de klantenservice voor toegang.", "Online registration is not open yet. Contact customer service for access."],

  // Overview
  "overview.welcome": ["Welkom, {name}", "Welcome, {name}"],
  "overview.intro": ["Hier ziet u in één oogopslag de status van uw apparatuur.", "See the status of your equipment at a glance."],
  "overview.devices": ["Apparaten", "Devices"],
  "overview.approved": ["Geregistreerd", "Registered"],
  "overview.pending": ["In behandeling", "In progress"],
  "overview.actionNeeded": ["Actie nodig", "Action needed"],
  "overview.due": ["Onderhoud gepland", "Maintenance due"],
  "overview.upcoming": ["Komende onderhouds- en garantiedata", "Upcoming maintenance and warranty dates"],
  "overview.noUpcoming": ["Geen geplande data in de komende 60 dagen.", "No dates in the next 60 days."],
  "overview.register": ["Apparaat registreren", "Register a device"],
  "overview.correctionAlert": ["{count} registratie(s) wachten op uw aanvulling.", "{count} registration(s) need more information from you."],
  "overview.help": ["Hulp nodig?", "Need help?"],
  "overview.helpText": ["Bij een storing of direct gevaar voor de zuurstofvoorziening belt u onze 24/7 storingsdienst. Bij direct medisch gevaar: bel 112.", "For a breakdown or an immediate risk to the oxygen supply, call our 24/7 breakdown service. In immediate medical danger: call 112."],
  "overview.empty": ["U heeft nog geen apparaten geregistreerd.", "You have not registered any devices yet."],
  "overview.emptyText": ["Registreer uw apparaat om onderhoudsherinneringen te ontvangen en de status te volgen.", "Register your device to receive maintenance reminders and follow its status."],

  // Devices
  "devices.title": ["Mijn apparaten", "My devices"],
  "devices.intro": ["Alle apparaten die u of uw organisatie heeft geregistreerd.", "All devices registered by you or your organization."],
  "devices.searchPlaceholder": ["Serienummer, model of referentie…", "Serial number, model or reference…"],
  "devices.empty": ["Geen apparaten gevonden", "No devices found"],
  "devices.col.device": ["Apparaat", "Device"],
  "devices.col.serial": ["Serienummer", "Serial number"],
  "devices.col.status": ["Status", "Status"],
  "devices.col.maintenance": ["Onderhoud", "Maintenance"],
  "devices.col.next": ["Volgend onderhoud", "Next maintenance"],
  "devices.col.place": ["Locatie", "Location"],
  "devices.personal": ["Persoonlijk", "Personal"],
  "devices.newTitle": ["Apparaat registreren", "Register a device"],
  "devices.newIntro": ["Vul de gegevens in zoals ze op het typeplaatje en uw aankoopbewijs staan. Wij controleren de registratie en laten u weten wanneer hij is goedgekeurd.", "Enter the details exactly as shown on the type plate and your proof of purchase. We will check the registration and let you know when it is approved."],
  "devices.editTitle": ["Registratie aanpassen", "Update registration"],
  "devices.section.device": ["Apparaat", "Device"],
  "devices.section.ownership": ["Eigendom en data", "Ownership and dates"],
  "devices.section.placement": ["Plaatsing", "Placement"],
  "devices.manufacturer": ["Fabrikant", "Manufacturer"],
  "devices.model": ["Model", "Model"],
  "devices.modelHint": ["Begin te typen om een model uit ons assortiment te kiezen, of vul het model zelf in.", "Start typing to pick a model from our range, or enter the model yourself."],
  "devices.serial": ["Serienummer", "Serial number"],
  "devices.serialHint": ["Staat op het typeplaatje, meestal aan de achter- of onderkant (SN of S/N).", "Shown on the type plate, usually on the back or bottom (SN or S/N)."],
  "devices.udi": ["UDI-code", "UDI code"],
  "devices.assetRef": ["Eigen inventarisnummer", "Your asset number"],
  "devices.ownership": ["Eigendom", "Ownership"],
  "devices.own.OWNED": ["Eigendom", "Owned"],
  "devices.own.RENTED": ["Gehuurd", "Rented"],
  "devices.own.LEASED": ["Geleased", "Leased"],
  "devices.own.LOANED": ["In bruikleen", "On loan"],
  "devices.supplier": ["Leverancier", "Supplier"],
  "devices.purchaseDate": ["Aankoopdatum", "Purchase date"],
  "devices.installationDate": ["Installatiedatum", "Installation date"],
  "devices.warrantyUntil": ["Garantie tot", "Warranty until"],
  "devices.organization": ["Organisatie", "Organization"],
  "devices.location": ["Locatie", "Location"],
  "devices.department": ["Afdeling", "Department"],
  "devices.notes": ["Opmerkingen voor Fermeditech", "Notes for Fermeditech"],
  "devices.submit": ["Registratie versturen", "Submit registration"],
  "devices.resubmit": ["Aanpassing versturen", "Submit changes"],
  "devices.submitted": ["Bedankt! Uw registratie {ref} is ontvangen. We laten u weten wanneer hij is gecontroleerd.", "Thank you! Your registration {ref} has been received. We will let you know when it has been checked."],
  "devices.disabled": ["Online registratie van apparaten is nog niet beschikbaar. Neem contact op met de klantenservice.", "Online device registration is not available yet. Please contact customer service."],
  "devices.reference": ["Referentie", "Reference"],
  "devices.registeredOn": ["Geregistreerd op", "Registered on"],
  "devices.lastMaintenance": ["Laatste onderhoud", "Last maintenance"],
  "devices.nextMaintenance": ["Volgend onderhoud", "Next maintenance"],
  "devices.details": ["Gegevens", "Details"],
  "devices.history": ["Geschiedenis", "History"],
  "devices.schedule": ["Planning", "Schedule"],
  "devices.qrTitle": ["QR-code", "QR code"],
  "devices.qrText": ["Plak deze code op het apparaat. Wie hem scant, ziet het model, de onderhoudsstatus en het nummer van onze storingsdienst — geen persoonsgegevens.", "Attach this code to the device. Anyone who scans it sees the model, the maintenance status and our breakdown number — no personal data."],
  "devices.print": ["Label afdrukken", "Print label"],
  "devices.correctionTitle": ["Aanvulling nodig", "More information needed"],
  "devices.rejectedTitle": ["Registratie niet goedgekeurd", "Registration not approved"],
  "devices.pendingInfo": ["Uw registratie wordt gecontroleerd. U ontvangt bericht zodra dit klaar is.", "Your registration is being checked. We will let you know when this is done."],
  "devices.duplicate": ["Dit serienummer is al geregistreerd. Is dit uw apparaat? Neem contact op met de klantenservice.", "This serial number is already registered. Is this your device? Please contact customer service."],
  "devices.reportProblem": ["Storing melden", "Report a breakdown"],

  // Status labels
  "reg.SUBMITTED": ["Ingediend", "Submitted"],
  "reg.VERIFICATION_PENDING": ["Wordt gecontroleerd", "Being checked"],
  "reg.CORRECTION_REQUESTED": ["Aanvulling nodig", "Information needed"],
  "reg.APPROVED": ["Geregistreerd", "Registered"],
  "reg.REJECTED": ["Afgewezen", "Rejected"],
  "ops.REGISTERED": ["Aangemeld", "Registered"],
  "ops.ACTIVE": ["In gebruik", "In use"],
  "ops.UNAVAILABLE": ["Niet beschikbaar", "Unavailable"],
  "ops.RETIRED": ["Buiten gebruik", "Retired"],
  "ops.ARCHIVED": ["Gearchiveerd", "Archived"],
  "mnt.OK": ["In orde", "OK"],
  "mnt.MAINTENANCE_DUE": ["Onderhoud gepland", "Maintenance due"],
  "mnt.UNDER_MAINTENANCE": ["In onderhoud", "Under maintenance"],
  "mnt.UNDER_REPAIR": ["In reparatie", "Under repair"],
  "kind.MAINTENANCE": ["Onderhoud", "Maintenance"],
  "kind.INSPECTION": ["Keuring", "Inspection"],
  "kind.WARRANTY_EXPIRY": ["Einde garantie", "Warranty ends"],
  "kind.DOCUMENT_EXPIRY": ["Document verloopt", "Document expires"],
  "field.registration": ["Registratie", "Registration"],
  "field.operational": ["Gebruik", "Use"],
  "field.maintenance": ["Onderhoud", "Maintenance"],
  "schedule.done": ["Uitgevoerd {date}", "Done {date}"],
  "schedule.open": ["Gepland", "Planned"],

  // Organizations
  "org.title": ["Organisatie", "Organization"],
  "org.members": ["Gebruikers", "Users"],
  "org.locations": ["Locaties", "Locations"],
  "org.departments": ["Afdelingen", "Departments"],
  "org.devices": ["{count} apparaten", "{count} devices"],
  "org.role.ORG_ADMIN": ["Beheerder", "Administrator"],
  "org.role.ORG_STAFF": ["Medewerker", "Staff member"],
  "org.status.ACTIVE": ["Actief", "Active"],
  "org.status.INVITED": ["Uitgenodigd", "Invited"],
  "org.you": ["(u)", "(you)"],
  "org.invite": ["Gebruiker uitnodigen", "Invite a user"],
  "org.inviteIntro": ["De gebruiker ontvangt een e-mail om een wachtwoord te kiezen. Bestaande klantaccounts worden direct toegevoegd.", "The user receives an e-mail to choose a password. Existing customer accounts are added directly."],
  "org.invited": ["Uitnodiging verstuurd", "Invitation sent"],
  "org.added": ["Gebruiker toegevoegd", "User added"],
  "org.role": ["Rol", "Role"],
  "org.remove": ["Verwijderen uit organisatie", "Remove from organization"],
  "org.leave": ["Organisatie verlaten", "Leave organization"],
  "org.confirmRemove": ["Weet u het zeker? Deze persoon verliest de toegang tot de apparaten van de organisatie.", "Are you sure? This person loses access to the organization's devices."],
  "org.addLocation": ["Locatie toevoegen", "Add location"],
  "org.addDepartment": ["Afdeling toevoegen", "Add department"],
  "org.name": ["Naam", "Name"],
  "org.street": ["Straat en huisnummer", "Street and number"],
  "org.postalCode": ["Postcode", "Postal code"],
  "org.city": ["Plaats", "City"],
  "org.country": ["Land", "Country"],
  "org.staffNotice": ["U kunt de organisatie bekijken. Beheerders kunnen gebruikers, locaties en afdelingen wijzigen.", "You can view the organization. Administrators can change users, locations and departments."],
  "org.noLocations": ["Nog geen locaties.", "No locations yet."],
  "org.noDepartments": ["Nog geen afdelingen.", "No departments yet."],
  "org.anyLocation": ["Geen specifieke locatie", "No specific location"],

  // Notifications
  "notif.title": ["Meldingen", "Notifications"],
  "notif.markAll": ["Alles als gelezen markeren", "Mark all as read"],
  "notif.empty": ["Geen meldingen", "No notifications"],
  "notif.unread": ["Ongelezen", "Unread"],
  "notif.device.approved": ["{device} is geregistreerd.", "{device} has been registered."],
  "notif.device.correction_requested": ["Aanvulling nodig voor {device}: {note}", "More information needed for {device}: {note}"],
  "notif.device.rejected": ["Registratie van {device} is afgewezen: {note}", "Registration of {device} was rejected: {note}"],
  "notif.device.transferred": ["{device} is aan uw account toegevoegd.", "{device} has been added to your account."],
  "notif.reminder.maintenance": ["Onderhoud {device} gepland op {date}.", "Maintenance of {device} due on {date}."],
  "notif.reminder.inspection": ["Keuring {device} gepland op {date}.", "Inspection of {device} due on {date}."],
  "notif.reminder.warranty_expiry": ["Garantie van {device} eindigt op {date}.", "Warranty of {device} ends on {date}."],
  "notif.org.added": ["U bent toegevoegd aan {org}.", "You have been added to {org}."],

  // Profile
  "profile.title": ["Mijn gegevens", "My details"],
  "profile.personal": ["Persoonlijke gegevens", "Personal details"],
  "profile.address": ["Adres", "Address"],
  "profile.preferences": ["Voorkeuren", "Preferences"],
  "profile.emailNote": ["Wilt u uw e-mailadres wijzigen? Neem contact op met de klantenservice.", "Want to change your e-mail address? Please contact customer service."],
  "profile.password": ["Wachtwoord wijzigen", "Change password"],
  "profile.passwordChanged": ["Uw wachtwoord is gewijzigd. Andere sessies zijn uitgelogd.", "Your password has been changed. Other sessions have been signed out."],
  "profile.privacy": ["Privacy", "Privacy"],
  "profile.privacyText": ["U kunt een kopie van uw gegevens of verwijdering van uw account aanvragen via de klantenservice.", "You can request a copy of your data or deletion of your account through customer service."],
} as const satisfies Record<string, readonly [string, string]>;

export type PortalKey = keyof typeof D;

export function translate(lang: PortalLang, key: PortalKey, vars?: Record<string, string | number>): string {
  const entry = D[key];
  let s: string = entry ? entry[lang === "en" ? 1 : 0] : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export const LangCtx = createContext<PortalLang>("nl");
export function useT() {
  const lang = useContext(LangCtx);
  return Object.assign((key: PortalKey, vars?: Record<string, string | number>) => translate(lang, key, vars), { lang });
}

export function initialLang(): PortalLang {
  if (typeof document === "undefined") return "nl";
  const m = document.cookie.match(/(?:^|;\s*)ft_lang=(nl|en)/);
  if (m) return m[1] as PortalLang;
  return navigator.language?.toLowerCase().startsWith("en") ? "en" : "nl";
}

export function setLangCookie(lang: PortalLang) {
  document.cookie = `ft_lang=${lang}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

export const fmtDay = (d: string | Date | null | undefined, lang: PortalLang) =>
  d ? new Date(d).toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Amsterdam" }) : "—";
export const fmtDateTime = (d: string | Date | null | undefined, lang: PortalLang) =>
  d ? new Date(d).toLocaleString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" }) : "—";

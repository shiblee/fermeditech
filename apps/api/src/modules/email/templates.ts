// Default e-mail templates (NL + EN). An admin-edited version in email_template_translations
// takes precedence. Placeholders: {{name}}. Paragraphs are separated by a blank line.
// `action` is the button label; the button links to {{actionUrl}}.

export interface TemplateText { subject: string; body: string; action?: string }
export interface TemplateDef { variables: string[]; nl: TemplateText; en: TemplateText }

export const EMAIL_TEMPLATES: Record<string, TemplateDef> = {
  "auth.verify_email": {
    variables: ["firstName", "actionUrl"],
    nl: {
      subject: "Bevestig uw e-mailadres",
      body: "Beste {{firstName}},\n\nBedankt voor het aanmaken van een account bij Fermeditech. Bevestig uw e-mailadres om uw account te activeren.\n\nDeze link is 48 uur geldig. Heeft u geen account aangemaakt? Dan kunt u deze e-mail negeren.",
      action: "E-mailadres bevestigen",
    },
    en: {
      subject: "Confirm your e-mail address",
      body: "Dear {{firstName}},\n\nThank you for creating a Fermeditech account. Please confirm your e-mail address to activate your account.\n\nThis link is valid for 48 hours. If you did not create an account, you can ignore this e-mail.",
      action: "Confirm e-mail address",
    },
  },
  "auth.password_reset": {
    variables: ["firstName", "actionUrl"],
    nl: {
      subject: "Wachtwoord opnieuw instellen",
      body: "Beste {{firstName}},\n\nWe hebben een verzoek ontvangen om het wachtwoord van uw account opnieuw in te stellen.\n\nDeze link is 1 uur geldig en kan één keer worden gebruikt. Heeft u dit niet aangevraagd? Dan kunt u deze e-mail negeren; uw wachtwoord blijft ongewijzigd.",
      action: "Nieuw wachtwoord instellen",
    },
    en: {
      subject: "Reset your password",
      body: "Dear {{firstName}},\n\nWe received a request to reset the password of your account.\n\nThis link is valid for 1 hour and can be used once. If you did not request this, you can ignore this e-mail; your password stays the same.",
      action: "Set a new password",
    },
  },
  "org.invite": {
    variables: ["inviterName", "organizationName", "actionUrl"],
    nl: {
      subject: "Uitnodiging voor {{organizationName}} op het Fermeditech-portaal",
      body: "Hallo,\n\n{{inviterName}} heeft u uitgenodigd voor het Fermeditech-klantportaal van {{organizationName}}. In het portaal ziet u de geregistreerde apparatuur, onderhoudsdata en meldingen.\n\nDeze uitnodiging is 7 dagen geldig.",
      action: "Uitnodiging accepteren",
    },
    en: {
      subject: "Invitation to {{organizationName}} on the Fermeditech portal",
      body: "Hello,\n\n{{inviterName}} has invited you to the Fermeditech customer portal of {{organizationName}}. In the portal you can see registered equipment, maintenance dates and notifications.\n\nThis invitation is valid for 7 days.",
      action: "Accept invitation",
    },
  },
  "device.approved": {
    variables: ["firstName", "deviceName", "serialNumber", "reference", "actionUrl"],
    nl: {
      subject: "Uw apparaat is geregistreerd ({{reference}})",
      body: "Beste {{firstName}},\n\nUw {{deviceName}} met serienummer {{serialNumber}} is gecontroleerd en geregistreerd. U vindt het apparaat, de QR-code en de onderhoudsplanning in het portaal.",
      action: "Bekijk apparaat",
    },
    en: {
      subject: "Your device has been registered ({{reference}})",
      body: "Dear {{firstName}},\n\nYour {{deviceName}} with serial number {{serialNumber}} has been checked and registered. You can find the device, its QR code and the maintenance schedule in the portal.",
      action: "View device",
    },
  },
  "device.correction_requested": {
    variables: ["firstName", "deviceName", "serialNumber", "note", "actionUrl"],
    nl: {
      subject: "Aanvulling nodig voor uw apparaatregistratie",
      body: "Beste {{firstName}},\n\nWe hebben aanvullende of gecorrigeerde gegevens nodig voor uw {{deviceName}} ({{serialNumber}}):\n\n{{note}}\n\nPas de registratie aan in het portaal; daarna controleren we hem opnieuw.",
      action: "Registratie aanpassen",
    },
    en: {
      subject: "More information needed for your device registration",
      body: "Dear {{firstName}},\n\nWe need additional or corrected information for your {{deviceName}} ({{serialNumber}}):\n\n{{note}}\n\nPlease update the registration in the portal; we will then check it again.",
      action: "Update registration",
    },
  },
  "device.rejected": {
    variables: ["firstName", "deviceName", "serialNumber", "note", "actionUrl"],
    nl: {
      subject: "Apparaatregistratie niet goedgekeurd",
      body: "Beste {{firstName}},\n\nWe kunnen de registratie van uw {{deviceName}} ({{serialNumber}}) helaas niet goedkeuren.\n\n{{note}}\n\nHeeft u vragen? Neem dan contact op met onze klantenservice.",
      action: "Naar het portaal",
    },
    en: {
      subject: "Device registration not approved",
      body: "Dear {{firstName}},\n\nUnfortunately we cannot approve the registration of your {{deviceName}} ({{serialNumber}}).\n\n{{note}}\n\nIf you have questions, please contact our customer service.",
      action: "Go to the portal",
    },
  },
  "device.reminder": {
    variables: ["firstName", "deviceName", "serialNumber", "kindLabel", "dueDate", "actionUrl"],
    nl: {
      subject: "Herinnering: {{kindLabel}} {{deviceName}} op {{dueDate}}",
      body: "Beste {{firstName}},\n\nVoor uw {{deviceName}} (serienummer {{serialNumber}}) staat {{kindLabel}} gepland op {{dueDate}}.\n\nPlan tijdig een afspraak, zodat uw apparaat veilig en betrouwbaar blijft werken.",
      action: "Bekijk apparaat",
    },
    en: {
      subject: "Reminder: {{kindLabel}} {{deviceName}} on {{dueDate}}",
      body: "Dear {{firstName}},\n\nYour {{deviceName}} (serial number {{serialNumber}}) is due for {{kindLabel}} on {{dueDate}}.\n\nPlease plan an appointment in time so your device keeps working safely and reliably.",
      action: "View device",
    },
  },
  "device.transferred": {
    variables: ["firstName", "deviceName", "serialNumber", "actionUrl"],
    nl: {
      subject: "Apparaat toegevoegd aan uw account",
      body: "Beste {{firstName}},\n\nDe {{deviceName}} met serienummer {{serialNumber}} is aan uw account overgedragen. U vindt hem nu in het portaal.",
      action: "Bekijk apparaat",
    },
    en: {
      subject: "Device added to your account",
      body: "Dear {{firstName}},\n\nThe {{deviceName}} with serial number {{serialNumber}} has been transferred to your account. You can now find it in the portal.",
      action: "View device",
    },
  },
  "service.received": {
    variables: ["firstName", "reference", "typeLabel", "deviceName", "emergencyPhone", "actionUrl"],
    nl: {
      subject: "Uw aanvraag {{reference}} is ontvangen",
      body: "Beste {{firstName}},\n\nWe hebben uw aanvraag voor {{typeLabel}} ontvangen onder referentie {{reference}}.\n\nApparaat: {{deviceName}}\n\nWe nemen zo snel mogelijk contact met u op om een afspraak te plannen. Bij een storing die niet kan wachten belt u onze 24/7 storingsdienst: {{emergencyPhone}}.",
      action: "Bekijk de status",
    },
    en: {
      subject: "Your request {{reference}} has been received",
      body: "Dear {{firstName}},\n\nWe have received your request for {{typeLabel}} under reference {{reference}}.\n\nDevice: {{deviceName}}\n\nWe will contact you as soon as possible to plan an appointment. For a breakdown that cannot wait, call our 24/7 breakdown service: {{emergencyPhone}}.",
      action: "View status",
    },
  },
  "service.update": {
    variables: ["firstName", "reference", "statusLabel", "note", "actionUrl"],
    nl: {
      subject: "Update over uw aanvraag {{reference}}: {{statusLabel}}",
      body: "Beste {{firstName}},\n\nDe status van uw aanvraag {{reference}} is gewijzigd naar: {{statusLabel}}.\n\n{{note}}",
      action: "Bekijk de aanvraag",
    },
    en: {
      subject: "Update on your request {{reference}}: {{statusLabel}}",
      body: "Dear {{firstName}},\n\nThe status of your request {{reference}} has changed to: {{statusLabel}}.\n\n{{note}}",
      action: "View the request",
    },
  },
  "service.appointment": {
    variables: ["firstName", "reference", "when", "address", "note", "actionUrl"],
    nl: {
      subject: "Afspraak gepland voor {{reference}}: {{when}}",
      body: "Beste {{firstName}},\n\nVoor uw aanvraag {{reference}} hebben we een afspraak gepland op {{when}}.\n\nAdres: {{address}}\n\n{{note}}\n\nKomt dit moment niet uit? Neem dan zo snel mogelijk contact met ons op.",
      action: "Bekijk de aanvraag",
    },
    en: {
      subject: "Appointment planned for {{reference}}: {{when}}",
      body: "Dear {{firstName}},\n\nFor your request {{reference}} we have planned an appointment on {{when}}.\n\nAddress: {{address}}\n\n{{note}}\n\nIf this time does not suit you, please contact us as soon as possible.",
      action: "View the request",
    },
  },
  "quotation.sent": {
    variables: ["firstName", "reference", "title", "total", "validUntil", "actionUrl"],
    nl: {
      subject: "Offerte {{reference}}: {{title}}",
      body: "Beste {{firstName}},\n\nHierbij ontvangt u onze offerte {{reference}} ({{title}}) voor een totaalbedrag van {{total}} inclusief btw. De offerte is geldig tot {{validUntil}}.\n\nU kunt de offerte online bekijken, downloaden als pdf en direct akkoord geven. Heeft u vragen? Neem gerust contact met ons op.",
      action: "Offerte bekijken",
    },
    en: {
      subject: "Quotation {{reference}}: {{title}}",
      body: "Dear {{firstName}},\n\nPlease find our quotation {{reference}} ({{title}}) for a total of {{total}} including VAT. The quotation is valid until {{validUntil}}.\n\nYou can view it online, download it as a PDF and accept it right away. If you have any questions, please contact us.",
      action: "View quotation",
    },
  },
  "quotation.decided": {
    variables: ["firstName", "reference", "customerName", "decision", "note", "actionUrl"],
    nl: {
      subject: "Offerte {{reference}} {{decision}} door {{customerName}}",
      body: "Hallo {{firstName}},\n\n{{customerName}} heeft offerte {{reference}} {{decision}}.\n\n{{note}}",
      action: "Open de offerte",
    },
    en: {
      subject: "Quotation {{reference}} {{decision}} by {{customerName}}",
      body: "Hello {{firstName}},\n\n{{customerName}} has {{decision}} quotation {{reference}}.\n\n{{note}}",
      action: "Open the quotation",
    },
  },
  "rental.received": {
    variables: ["firstName", "reference", "period", "actionUrl"],
    nl: {
      subject: "Uw huuraanvraag {{reference}} is ontvangen",
      body: "Beste {{firstName}},\n\nWe hebben uw huuraanvraag ontvangen onder referentie {{reference}} voor de periode {{period}}.\n\nWe controleren de beschikbaarheid en sturen u zo snel mogelijk een offerte.",
      action: "Bekijk uw aanvraag",
    },
    en: {
      subject: "Your rental request {{reference}} has been received",
      body: "Dear {{firstName}},\n\nWe have received your rental request under reference {{reference}} for the period {{period}}.\n\nWe will check availability and send you a quotation as soon as possible.",
      action: "View your request",
    },
  },
  "rental.update": {
    variables: ["firstName", "reference", "period", "statusLabel", "note", "actionUrl"],
    nl: {
      subject: "Huur {{reference}}: {{statusLabel}}",
      body: "Beste {{firstName}},\n\nDe status van uw huur {{reference}} ({{period}}) is: {{statusLabel}}.\n\n{{note}}",
      action: "Bekijk de huur",
    },
    en: {
      subject: "Rental {{reference}}: {{statusLabel}}",
      body: "Dear {{firstName}},\n\nThe status of your rental {{reference}} ({{period}}) is: {{statusLabel}}.\n\n{{note}}",
      action: "View the rental",
    },
  },
  "holiday.received": {
    variables: ["firstName", "reference", "destination", "period", "holidayPhone", "actionUrl"],
    nl: {
      subject: "Uw aanvraag vakantielevering {{reference}} is ontvangen",
      body: "Beste {{firstName}},\n\nWe hebben uw aanvraag voor zuurstof op vakantie ontvangen onder referentie {{reference}}.\n\nBestemming: {{destination}}\nPeriode: {{period}}\n\nWe controleren of levering op uw bestemming mogelijk is en nemen contact met u op. Heeft u vragen? Bel ons op {{holidayPhone}}.",
      action: "Bekijk uw aanvraag",
    },
    en: {
      subject: "Your holiday oxygen request {{reference}} has been received",
      body: "Dear {{firstName}},\n\nWe have received your request for oxygen on holiday under reference {{reference}}.\n\nDestination: {{destination}}\nPeriod: {{period}}\n\nWe will check whether delivery to your destination is possible and contact you. Questions? Call us on {{holidayPhone}}.",
      action: "View your request",
    },
  },
  "holiday.update": {
    variables: ["firstName", "reference", "destination", "period", "statusLabel", "note", "holidayPhone", "actionUrl"],
    nl: {
      subject: "Vakantielevering {{reference}}: {{statusLabel}}",
      body: "Beste {{firstName}},\n\nDe status van uw vakantielevering {{reference}} ({{destination}}, {{period}}) is: {{statusLabel}}.\n\n{{note}}\n\nVragen? Bel ons op {{holidayPhone}}.",
      action: "Bekijk de aanvraag",
    },
    en: {
      subject: "Holiday delivery {{reference}}: {{statusLabel}}",
      body: "Dear {{firstName}},\n\nThe status of your holiday delivery {{reference}} ({{destination}}, {{period}}) is: {{statusLabel}}.\n\n{{note}}\n\nQuestions? Call us on {{holidayPhone}}.",
      action: "View the request",
    },
  },
  "training.update": {
    variables: ["firstName", "reference", "course", "when", "participants", "statusLabel", "note", "actionUrl"],
    nl: {
      subject: "Training {{course}}: {{statusLabel}} ({{reference}})",
      body: "Beste {{firstName}},\n\nUw boeking {{reference}} voor de training {{course}} ({{participants}} deelnemer(s), {{when}}) heeft de status: {{statusLabel}}.\n\n{{note}}",
      action: "Bekijk uw trainingen",
    },
    en: {
      subject: "Training {{course}}: {{statusLabel}} ({{reference}})",
      body: "Dear {{firstName}},\n\nYour booking {{reference}} for the training {{course}} ({{participants}} participant(s), {{when}}) has the status: {{statusLabel}}.\n\n{{note}}",
      action: "View your trainings",
    },
  },
  "auth.email_change": {
    variables: ["firstName", "newEmail", "actionUrl"],
    nl: {
      subject: "Bevestig uw nieuwe e-mailadres",
      body: "Beste {{firstName}},\n\nU heeft gevraagd om {{newEmail}} te gebruiken voor uw Fermeditech-account. Bevestig dit adres om de wijziging door te voeren.\n\nDeze link is 24 uur geldig. Heeft u dit niet gevraagd? Dan kunt u deze e-mail negeren.",
      action: "E-mailadres bevestigen",
    },
    en: {
      subject: "Confirm your new e-mail address",
      body: "Dear {{firstName}},\n\nYou asked to use {{newEmail}} for your Fermeditech account. Confirm this address to complete the change.\n\nThis link is valid for 24 hours. If you did not ask for this, you can ignore this e-mail.",
      action: "Confirm e-mail address",
    },
  },
  "auth.email_changed": {
    variables: ["firstName", "newEmail", "supportPhone"],
    nl: {
      subject: "Het e-mailadres van uw account is gewijzigd",
      body: "Beste {{firstName}},\n\nHet e-mailadres van uw Fermeditech-account is gewijzigd in {{newEmail}}. Vanaf nu ontvangt u berichten op dat adres.\n\nHeeft u dit niet zelf gedaan? Neem dan direct contact op met onze klantenservice: {{supportPhone}}.",
    },
    en: {
      subject: "The e-mail address of your account has changed",
      body: "Dear {{firstName}},\n\nThe e-mail address of your Fermeditech account has been changed to {{newEmail}}. From now on you will receive messages at that address.\n\nIf you did not do this yourself, contact our customer service immediately: {{supportPhone}}.",
    },
  },
  "privacy.verify": {
    variables: ["reference", "typeLabel", "actionUrl"],
    nl: {
      subject: "Bevestig uw privacyverzoek {{reference}}",
      body: "Beste heer, mevrouw,\n\nWe hebben een verzoek ontvangen ({{typeLabel}}) voor dit e-mailadres. Om uw gegevens te beschermen behandelen we het pas nadat u heeft bevestigd dat het van u komt.\n\nDeze link is 7 dagen geldig. Heeft u geen verzoek gedaan? Dan kunt u deze e-mail negeren.",
      action: "Verzoek bevestigen",
    },
    en: {
      subject: "Confirm your privacy request {{reference}}",
      body: "Dear Sir or Madam,\n\nWe have received a request ({{typeLabel}}) for this e-mail address. To protect your data, we only handle it after you confirm that it comes from you.\n\nThis link is valid for 7 days. If you did not make a request, you can ignore this e-mail.",
      action: "Confirm request",
    },
  },
  "privacy.update": {
    variables: ["reference", "typeLabel", "statusLabel", "resolution", "actionUrl"],
    nl: {
      subject: "Uw privacyverzoek {{reference}}: {{statusLabel}}",
      body: "Beste heer, mevrouw,\n\nUw verzoek {{reference}} ({{typeLabel}}) heeft de status: {{statusLabel}}.\n\n{{resolution}}\n\nHeeft u vragen of bent u het niet eens met de afhandeling? Neem dan contact met ons op. U kunt ook een klacht indienen bij de Autoriteit Persoonsgegevens.",
    },
    en: {
      subject: "Your privacy request {{reference}}: {{statusLabel}}",
      body: "Dear Sir or Madam,\n\nYour request {{reference}} ({{typeLabel}}) has the status: {{statusLabel}}.\n\n{{resolution}}\n\nIf you have questions or disagree with how it was handled, please contact us. You may also lodge a complaint with the Dutch Data Protection Authority (Autoriteit Persoonsgegevens).",
    },
  },
  "auth.welcome": {
    variables: ["firstName", "actionUrl", "supportPhone"],
    nl: {
      subject: "Welkom bij Fermeditech: uw account is actief",
      body: "Beste {{firstName}},\n\nUw e-mailadres is bevestigd en uw account is nu actief. Welkom bij Fermeditech!\n\nIn het klantportaal kunt u uw apparaten registreren, onderhoud en reparaties aanvragen, offertes en huurovereenkomsten bekijken en zuurstof voor op vakantie aanvragen.\n\nVragen? Bel onze klantenservice op {{supportPhone}}. Bij een storing is onze storingsdienst 24/7 bereikbaar.",
      action: "Naar het klantportaal",
    },
    en: {
      subject: "Welcome to Fermeditech: your account is active",
      body: "Dear {{firstName}},\n\nYour e-mail address is confirmed and your account is now active. Welcome to Fermeditech!\n\nIn the customer portal you can register your devices, request maintenance and repairs, view quotations and rental agreements, and request oxygen for your holiday.\n\nQuestions? Call our customer service on {{supportPhone}}. For breakdowns, our service line is available 24/7.",
      action: "Go to the customer portal",
    },
  },
  "inquiry.received": {
    variables: ["name", "reference", "subject", "supportPhone", "emergencyPhone"],
    nl: {
      subject: "We hebben uw bericht ontvangen ({{reference}})",
      body: "Beste {{name}},\n\nBedankt voor uw bericht aan Fermeditech. We hebben het goed ontvangen en nemen zo snel mogelijk contact met u op, meestal binnen één werkdag.\n\nUw referentienummer: {{reference}}\nOnderwerp: {{subject}}\n\nWilt u iets aanvullen? Beantwoord dan deze e-mail of bel onze klantenservice op {{supportPhone}} en noem uw referentienummer.\n\nIs uw zuurstofapparatuur uitgevallen? Wacht dan niet op ons antwoord, maar bel de storingsdienst (24/7) op {{emergencyPhone}}.",
    },
    en: {
      subject: "We have received your message ({{reference}})",
      body: "Dear {{name}},\n\nThank you for contacting Fermeditech. We have received your message and will get back to you as soon as possible, usually within one working day.\n\nYour reference number: {{reference}}\nSubject: {{subject}}\n\nWant to add something? Reply to this e-mail or call our customer service on {{supportPhone}} and mention your reference number.\n\nHas your oxygen equipment stopped working? Do not wait for our reply: call the breakdown service (24/7) on {{emergencyPhone}}.",
    },
  },
  "auth.account_invite": {
    variables: ["firstName", "organization", "actionUrl"],
    nl: {
      subject: "Uw toegang tot het Fermeditech-portaal voor {{organization}}",
      body: "Beste {{firstName}},\n\nFermeditech heeft een account voor u aangemaakt in het portaal voor fabrikanten, voor {{organization}}. Daar ziet u uw producten bij Fermeditech, aan welke klanten (op referentie) ze zijn uitgegeven en de volledige geschiedenis van elk apparaat.\n\nKies een wachtwoord om uw account te activeren. Deze link is 7 dagen geldig.",
      action: "Wachtwoord kiezen",
    },
    en: {
      subject: "Your access to the Fermeditech portal for {{organization}}",
      body: "Dear {{firstName}},\n\nFermeditech has created an account for you in its manufacturer portal, for {{organization}}. There you can see your products at Fermeditech, which customers (by reference) they are assigned to, and the full history of every unit.\n\nChoose a password to activate your account. This link is valid for 7 days.",
      action: "Choose a password",
    },
  },
  "manufacturer.activity": {
    variables: ["name", "headline", "product", "serialNumber", "details", "insight", "actionUrl"],
    nl: {
      subject: "{{product}} ({{serialNumber}}): {{headline}}",
      body: "Beste {{name}},\n\n{{headline}}\n\n{{details}}\n\n{{insight}}",
      action: "Bekijk de geschiedenis van dit apparaat",
    },
    en: {
      subject: "{{product}} ({{serialNumber}}): {{headline}}",
      body: "Dear {{name}},\n\n{{headline}}\n\n{{details}}\n\n{{insight}}",
      action: "View this unit's history",
    },
  },
  "manufacturer.digest": {
    variables: ["name", "period", "summary", "insight", "actionUrl"],
    nl: {
      subject: "Weekoverzicht Fermeditech: uw producten ({{period}})",
      body: "Beste {{name}},\n\nHier is het overzicht van uw producten bij Fermeditech over {{period}}.\n\n{{summary}}\n\n{{insight}}",
      action: "Naar het portaal",
    },
    en: {
      subject: "Fermeditech weekly report: your products ({{period}})",
      body: "Dear {{name}},\n\nHere is the report on your products at Fermeditech for {{period}}.\n\n{{summary}}\n\n{{insight}}",
      action: "Open the portal",
    },
  },
};

export const REMINDER_KIND_LABEL: Record<string, { nl: string; en: string }> = {
  MAINTENANCE: { nl: "onderhoud", en: "maintenance" },
  INSPECTION: { nl: "keuring", en: "inspection" },
  WARRANTY_EXPIRY: { nl: "het einde van de garantie", en: "the end of the warranty" },
  DOCUMENT_EXPIRY: { nl: "het verlopen van een document", en: "a document expiry" },
};

// Default e-mail templates (NL + EN). An admin-edited version in email_template_translations
// takes precedence. Placeholders: {{name}}. Paragraphs are separated by a blank line.
// `action` is the button label; the button links to {{actionUrl}}.

export interface TemplateText { subject: string; body: string; action?: string }
export interface TemplateDef { variables: string[]; nl: TemplateText; en: TemplateText }

export const EMAIL_TEMPLATES: Record<string, TemplateDef> = {
  "auth.password_code": {
    variables: ["name", "code", "minutes"],
    nl: {
      subject: "Uw code om het wachtwoord te herstellen: {{code}}",
      body: "Beste {{name}},\n\nUw code om een nieuw wachtwoord in te stellen voor de fabrikantenomgeving van Fermeditech is:\n\n{{code}}\n\nVoer deze code in op de website. De code is {{minutes}} minuten geldig en kan één keer worden gebruikt. Heeft u dit niet aangevraagd? Dan kunt u deze e-mail negeren; uw wachtwoord blijft ongewijzigd.",
    },
    en: {
      subject: "Your code to reset your password: {{code}}",
      body: "Dear {{name}},\n\nYour code to set a new password for the Fermeditech manufacturer area is:\n\n{{code}}\n\nEnter this code on the website. It is valid for {{minutes}} minutes and can be used once. If you did not request this, you can ignore this e-mail; your password stays the same.",
    },
  },
  "auth.password_reset": {
    variables: ["name", "actionUrl"],
    nl: {
      subject: "Wachtwoord opnieuw instellen",
      body: "Beste {{name}},\n\nWe hebben een verzoek ontvangen om het wachtwoord van uw account opnieuw in te stellen.\n\nDeze link is 1 uur geldig en kan één keer worden gebruikt. Heeft u dit niet aangevraagd? Dan kunt u deze e-mail negeren; uw wachtwoord blijft ongewijzigd.",
      action: "Nieuw wachtwoord instellen",
    },
    en: {
      subject: "Reset your password",
      body: "Dear {{name}},\n\nWe received a request to reset the password of your account.\n\nThis link is valid for 1 hour and can be used once. If you did not request this, you can ignore this e-mail; your password stays the same.",
      action: "Set a new password",
    },
  },
  "service.received": {
    variables: ["name", "reference", "typeLabel", "deviceName", "emergencyPhone"],
    nl: {
      subject: "Uw aanvraag {{reference}} is ontvangen",
      body: "Beste {{name}},\n\nWe hebben uw aanvraag voor {{typeLabel}} ontvangen onder referentie {{reference}}.\n\nApparaat: {{deviceName}}\n\nWe nemen zo snel mogelijk contact met u op om een afspraak te plannen. Bij een storing die niet kan wachten belt u onze 24/7 storingsdienst: {{emergencyPhone}}.",
    },
    en: {
      subject: "Your request {{reference}} has been received",
      body: "Dear {{name}},\n\nWe have received your request for {{typeLabel}} under reference {{reference}}.\n\nDevice: {{deviceName}}\n\nWe will contact you as soon as possible to plan an appointment. For a breakdown that cannot wait, call our 24/7 breakdown service: {{emergencyPhone}}.",
    },
  },
  "service.update": {
    variables: ["name", "reference", "statusLabel", "note"],
    nl: {
      subject: "Update over uw aanvraag {{reference}}: {{statusLabel}}",
      body: "Beste {{name}},\n\nDe status van uw aanvraag {{reference}} is gewijzigd naar: {{statusLabel}}.\n\n{{note}}",
    },
    en: {
      subject: "Update on your request {{reference}}: {{statusLabel}}",
      body: "Dear {{name}},\n\nThe status of your request {{reference}} has changed to: {{statusLabel}}.\n\n{{note}}",
    },
  },
  "service.appointment": {
    variables: ["name", "reference", "when", "address", "note"],
    nl: {
      subject: "Afspraak gepland voor {{reference}}: {{when}}",
      body: "Beste {{name}},\n\nVoor uw aanvraag {{reference}} hebben we een afspraak gepland op {{when}}.\n\nAdres: {{address}}\n\n{{note}}\n\nKomt dit moment niet uit? Neem dan zo snel mogelijk contact met ons op.",
    },
    en: {
      subject: "Appointment planned for {{reference}}: {{when}}",
      body: "Dear {{name}},\n\nFor your request {{reference}} we have planned an appointment on {{when}}.\n\nAddress: {{address}}\n\n{{note}}\n\nIf this time does not suit you, please contact us as soon as possible.",
    },
  },
  "holiday.received": {
    variables: ["name", "reference", "destination", "period", "holidayPhone"],
    nl: {
      subject: "Uw aanvraag vakantielevering {{reference}} is ontvangen",
      body: "Beste {{name}},\n\nWe hebben uw aanvraag voor zuurstof op vakantie ontvangen onder referentie {{reference}}.\n\nBestemming: {{destination}}\nPeriode: {{period}}\n\nWe controleren of levering op uw bestemming mogelijk is en nemen contact met u op. Heeft u vragen? Bel ons op {{holidayPhone}}.",
    },
    en: {
      subject: "Your holiday oxygen request {{reference}} has been received",
      body: "Dear {{name}},\n\nWe have received your request for oxygen on holiday under reference {{reference}}.\n\nDestination: {{destination}}\nPeriod: {{period}}\n\nWe will check whether delivery to your destination is possible and contact you. Questions? Call us on {{holidayPhone}}.",
    },
  },
  "holiday.update": {
    variables: ["name", "reference", "destination", "period", "statusLabel", "note", "holidayPhone"],
    nl: {
      subject: "Vakantielevering {{reference}}: {{statusLabel}}",
      body: "Beste {{name}},\n\nDe status van uw vakantielevering {{reference}} ({{destination}}, {{period}}) is: {{statusLabel}}.\n\n{{note}}\n\nVragen? Bel ons op {{holidayPhone}}.",
    },
    en: {
      subject: "Holiday delivery {{reference}}: {{statusLabel}}",
      body: "Dear {{name}},\n\nThe status of your holiday delivery {{reference}} ({{destination}}, {{period}}) is: {{statusLabel}}.\n\n{{note}}\n\nQuestions? Call us on {{holidayPhone}}.",
    },
  },
  "auth.email_change": {
    variables: ["name", "newEmail", "actionUrl"],
    nl: {
      subject: "Bevestig uw nieuwe e-mailadres",
      body: "Beste {{name}},\n\nU heeft gevraagd om {{newEmail}} te gebruiken voor uw Fermeditech-account. Bevestig dit adres om de wijziging door te voeren.\n\nDeze link is 24 uur geldig. Heeft u dit niet gevraagd? Dan kunt u deze e-mail negeren.",
      action: "E-mailadres bevestigen",
    },
    en: {
      subject: "Confirm your new e-mail address",
      body: "Dear {{name}},\n\nYou asked to use {{newEmail}} for your Fermeditech account. Confirm this address to complete the change.\n\nThis link is valid for 24 hours. If you did not ask for this, you can ignore this e-mail.",
      action: "Confirm e-mail address",
    },
  },
  "auth.email_changed": {
    variables: ["name", "newEmail", "supportPhone"],
    nl: {
      subject: "Het e-mailadres van uw account is gewijzigd",
      body: "Beste {{name}},\n\nHet e-mailadres van uw Fermeditech-account is gewijzigd in {{newEmail}}. Vanaf nu ontvangt u berichten op dat adres.\n\nHeeft u dit niet zelf gedaan? Neem dan direct contact op met onze klantenservice: {{supportPhone}}.",
    },
    en: {
      subject: "The e-mail address of your account has changed",
      body: "Dear {{name}},\n\nThe e-mail address of your Fermeditech account has been changed to {{newEmail}}. From now on you will receive messages at that address.\n\nIf you did not do this yourself, contact our customer service immediately: {{supportPhone}}.",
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
  "inquiry.update": {
    variables: ["name", "reference", "subject", "statusLabel", "note"],
    nl: {
      subject: "Update over uw bericht {{reference}}: {{statusLabel}}",
      body: "Beste {{name}},\n\nDe status van uw bericht {{reference}} ({{subject}}) is: {{statusLabel}}.\n\n{{note}}\n\nWilt u nog iets laten weten? Beantwoord dan deze e-mail en noem uw referentienummer.",
    },
    en: {
      subject: "Update on your message {{reference}}: {{statusLabel}}",
      body: "Dear {{name}},\n\nThe status of your message {{reference}} ({{subject}}) is: {{statusLabel}}.\n\n{{note}}\n\nWant to add something? Reply to this e-mail and mention your reference number.",
    },
  },
};

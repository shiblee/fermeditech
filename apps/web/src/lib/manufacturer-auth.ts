// Manufacturer sign-in pages inside the website (D54): addresses and texts in Dutch and English.
// The manufacturer area itself (/manufacturer) stays in the admin style.

export type AuthLang = "nl" | "en";
export type AuthPage = "login" | "forgot" | "newPassword";

const SEGMENTS: Record<AuthLang, { base: string; pages: Record<AuthPage, string> }> = {
  nl: { base: "fabrikant", pages: { login: "inloggen", forgot: "wachtwoord-vergeten", newPassword: "nieuw-wachtwoord" } },
  en: { base: "manufacturer", pages: { login: "login", forgot: "forgot-password", newPassword: "new-password" } },
};

/** Which sign-in pages: manufacturers (default) or the customer portal (same forms, own addresses). */
export type AuthArea = "manufacturer" | "customer";

const CUSTOMER_SEGMENTS: typeof SEGMENTS = {
  nl: { base: "klant", pages: { login: "inloggen", forgot: "wachtwoord-vergeten", newPassword: "nieuw-wachtwoord" } },
  en: { base: "customer", pages: { login: "login", forgot: "forgot-password", newPassword: "new-password" } },
};

export const authLang = (locale: string): AuthLang => (locale === "en" ? "en" : "nl");

/** /nl/fabrikant/inloggen, /en/manufacturer/login, … (customer area: /nl/klant/inloggen, /en/customer/login, …) */
export function authPath(lang: AuthLang, page: AuthPage, query?: Record<string, string>, area: AuthArea = "manufacturer") {
  const s = (area === "customer" ? CUSTOMER_SEGMENTS : SEGMENTS)[lang];
  const qs = query ? `?${new URLSearchParams(query)}` : "";
  return `/${lang}/${s.base}/${s.pages[page]}${qs}`;
}

/** The customer portal's request-access page: /nl/klant/toegang-aanvragen, /en/customer/request-access. */
export const customerRequestPath = (lang: AuthLang) => (lang === "en" ? "/en/customer/request-access" : "/nl/klant/toegang-aanvragen");

/** In the browser: the sign-in page in the language the visitor last browsed in (ft_lang cookie). */
export function loginPathForBrowser(area: AuthArea = "manufacturer") {
  const lang: AuthLang = typeof document !== "undefined" && /(?:^|;\s*)ft_lang=en/.test(document.cookie) ? "en" : "nl";
  return authPath(lang, "login", undefined, area);
}

/** The page for /<locale>/<base>/<slug>, or null when the address is not a sign-in page in that language. */
export function authPageFrom(locale: string, base: string, slug: string): AuthPage | null {
  if (locale !== "nl" && locale !== "en") return null;
  const s = SEGMENTS[locale];
  if (base !== s.base) return null;
  return (Object.entries(s.pages).find(([, v]) => v === slug)?.[0] as AuthPage | undefined) ?? null;
}

const T = {
  label: ["Fabrikanten", "Manufacturers"],
  menuLink: ["Fabrikant login", "Manufacturer login"],
  signIn: ["Inloggen", "Sign in"],
  signingIn: ["Bezig met inloggen…", "Signing in…"],
  signInIntro: ["Log in met het e-mailadres en wachtwoord die u van Fermeditech heeft ontvangen.", "Sign in with the e-mail address and password you received from Fermeditech."],
  email: ["E-mailadres", "E-mail address"],
  password: ["Wachtwoord", "Password"],
  newPassword: ["Nieuw wachtwoord", "New password"],
  required: ["Vul dit veld in.", "Please fill in this field."],
  forgot: ["Wachtwoord vergeten?", "Forgot your password?"],
  requestAccess: ["Nog geen account? Toegang aanvragen", "No account yet? Request access"],
  forgotTitle: ["Wachtwoord vergeten", "Forgot your password"],
  forgotIntro: ["Vul uw e-mailadres in. U ontvangt een code van 6 cijfers waarmee u een nieuw wachtwoord instelt.", "Enter your e-mail address. You will receive a 6-digit code to set a new password."],
  sendCode: ["Code versturen", "Send code"],
  sending: ["Bezig met versturen…", "Sending…"],
  toLogin: ["Terug naar inloggen", "Back to sign in"],
  codeTitle: ["Voer de code in", "Enter the code"],
  codeIntro: ["Als {email} een fabrikantaccount heeft, hebben we een code van 6 cijfers gestuurd. De code is 10 minuten geldig.", "If {email} has a manufacturer account, we have sent a 6-digit code. The code is valid for 10 minutes."],
  code: ["Code", "Code"],
  codeFormat: ["Voer de code van 6 cijfers in.", "Enter the 6-digit code."],
  codeWrong: ["Deze code klopt niet of is verlopen.", "This code is wrong or has expired."],
  verify: ["Code controleren", "Check code"],
  verifying: ["Bezig met controleren…", "Checking…"],
  resend: ["Nieuwe code sturen", "Send a new code"],
  resendIn: ["Nieuwe code sturen ({n} s)", "Send a new code ({n} s)"],
  resent: ["Er is een nieuwe code verstuurd.", "A new code has been sent."],
  otherEmail: ["Ander e-mailadres", "Use another e-mail address"],
  close: ["Sluiten", "Close"],
  noMail: ["Geen e-mail ontvangen? Kijk ook in uw map met ongewenste e-mail.", "No e-mail? Please also check your spam folder."],
  newTitle: ["Nieuw wachtwoord instellen", "Set a new password"],
  newIntro: ["Kies een nieuw, sterk wachtwoord voor {email}.", "Choose a new, strong password for {email}."],
  save: ["Wachtwoord opslaan", "Save password"],
  saving: ["Bezig met opslaan…", "Saving…"],
  expired: ["Deze stap is verlopen. Vraag een nieuwe code aan.", "This step has expired. Please request a new code."],
  startAgain: ["Nieuwe code aanvragen", "Request a new code"],
  resetDone: ["Uw wachtwoord is gewijzigd. U kunt nu inloggen.", "Your password has been changed. You can now sign in."],
  passwordHint: ["Het wachtwoord voldoet nog niet aan alle eisen hieronder.", "The password does not meet all the requirements below yet."],
  secure: ["Beveiligde verbinding. Elke aanmelding wordt vastgelegd.", "Secure connection. Every sign-in is logged."],
  benefitsTitle: ["De fabrikantenomgeving", "The manufacturer area"],
  benefit1: ["Al uw producten bij Fermeditech", "All your products at Fermeditech"],
  benefit2: ["Waar elk apparaat nu is", "Where each unit is now"],
  benefit3: ["De volledige geschiedenis per apparaat", "The complete history of each unit"],
  helpTitle: ["Hulp nodig?", "Need help?"],
  helpText: ["Nog geen inloggegevens of lukt inloggen niet? Neem contact met ons op.", "No sign-in details yet, or trouble signing in? Please contact us."],
  showPassword: ["Wachtwoord tonen", "Show password"],
  hidePassword: ["Wachtwoord verbergen", "Hide password"],
  pwStrength: ["Sterkte", "Strength"],
  pwStrength0: ["Nog geen wachtwoord", "No password yet"],
  pwStrength1: ["Zwak", "Weak"],
  pwStrength2: ["Redelijk", "Fair"],
  pwStrength3: ["Goed", "Good"],
  pwStrength4: ["Sterk", "Strong"],
  pwLength: ["Minstens 12 tekens", "At least 12 characters"],
  pwLower: ["Een kleine letter", "A lowercase letter"],
  pwUpper: ["Een hoofdletter", "A capital letter"],
  pwNumber: ["Een cijfer", "A number"],
  pwSymbol: ["Een speciaal teken, zoals ! ? # of -", "A special character, such as ! ? # or -"],
  pwMet: ["voldaan", "met"],
  pwNotMet: ["nog niet voldaan", "not met yet"],
  "err.INVALID_CREDENTIALS": ["E-mailadres of wachtwoord is onjuist.", "E-mail address or password is incorrect."],
  "err.ACCOUNT_LOCKED": ["Te veel mislukte pogingen. Probeer het over 15 minuten opnieuw.", "Too many failed attempts. Please try again in 15 minutes."],
  "err.CAPTCHA_INVALID": ["Het antwoord op de som klopt niet. Probeer de nieuwe som.", "The answer to the sum is not correct. Please try the new sum."],
  "err.RATE_LIMITED": ["Te veel pogingen. Probeer het later opnieuw.", "Too many attempts. Please try again later."],
  "err.TOKEN_INVALID": ["Deze stap is verlopen. Vraag een nieuwe code aan.", "This step has expired. Please request a new code."],
  "err.generic": ["Er ging iets mis. Probeer het opnieuw.", "Something went wrong. Please try again."],
  captcha: ["Beveiligingsvraag", "Security check"],
  captchaQuestion: ["Hoeveel is {q}?", "What is {q}?"],
  newSum: ["Andere som", "Different sum"],
} as const satisfies Record<string, readonly [string, string]>;

export type AuthKey = keyof typeof T;

/** Texts that differ on the customer portal's sign-in pages. */
const CUSTOMER_T: Partial<Record<AuthKey, readonly [string, string]>> = {
  label: ["Klantenportaal", "Customer portal"],
  codeIntro: ["Als {email} een account in het klantenportaal heeft, hebben we een code van 6 cijfers gestuurd. De code is 10 minuten geldig.", "If {email} has a customer portal account, we have sent a 6-digit code. The code is valid for 10 minutes."],
  benefitsTitle: ["Het klantenportaal", "The customer portal"],
};

export function tr(lang: AuthLang, key: AuthKey, vars?: Record<string, string | number>, area: AuthArea = "manufacturer"): string {
  let s: string = ((area === "customer" ? CUSTOMER_T[key] : undefined) ?? T[key])[lang === "en" ? 1 : 0];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

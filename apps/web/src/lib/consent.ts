// Shared by the consent banner (client) and the layout's inline script (server).
export const CONSENT_COOKIE = "ft_consent";
/** Bump to ask everyone again (for example after the cookie policy changes). */
export const CONSENT_VERSION = "2026-12";

/**
 * Inline script in <head>, run before first paint, so nothing jumps once JavaScript loads (CLS):
 * - "js" on <html>: styles for JavaScript-enhanced widgets apply from the first frame (the catalogue
 *   filters start collapsed on phones); without JavaScript they stay usable.
 * - "consented": the visitor already chose, so the server-rendered cookie banner is hidden.
 */
export const PREPAINT_SCRIPT = `document.documentElement.classList.add("js");try{if(/(?:^|;\\s*)${CONSENT_COOKIE}=[^;]*${CONSENT_VERSION.replace("-", "\\-")}/.test(document.cookie))document.documentElement.classList.add("consented")}catch(e){}`;

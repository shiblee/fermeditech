/**
 * Inline script in <head>, run before first paint: "js" on <html>, so styles for JavaScript-enhanced widgets apply
 * from the first frame (the catalogue filters start collapsed on phones) and nothing jumps once JavaScript loads
 * (CLS). Without JavaScript the widgets stay usable.
 */
export const PREPAINT_SCRIPT = `document.documentElement.classList.add("js");`;

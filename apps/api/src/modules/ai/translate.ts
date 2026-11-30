// Optional AI translation drafts (spec §19.6, §29). Off by default: needs the `aiAssistance` feature switch
// and Anthropic credentials (ANTHROPIC_API_KEY). The result is only ever a draft that a person reviews and
// publishes; medical and legal content still needs a Medical Content Reviewer.
//
// Only human-readable strings are sent: links, image references, identifiers and settings are kept out of
// the request and copied unchanged. The model returns one translation per numbered string (structured
// output), and every string must come back before anything is saved.
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { AppError } from "../../core/errors.js";
import { getSettingsMap } from "../settings/service.js";

export const AI_MODEL = process.env.AI_MODEL || "claude-opus-5-5";
const LANG_NAME: Record<string, string> = { nl: "Dutch (Netherlands)", en: "English (UK spelling)" };

/** Keys whose values are never translated (links, media, ids, enums, CSS-like options). */
const SKIP_KEYS = new Set(["href", "url", "image", "mobileImage", "icon", "type", "inquiryType", "defaultType", "style", "tone", "productIds", "mediaId", "id", "canonical", "ogImage", "robots", "slug", "background"]);

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/** Collects translatable strings with a path so they can be put back exactly where they came from. */
export function extractStrings(value: Json, path: (string | number)[] = [], out: { path: (string | number)[]; text: string }[] = []) {
  if (typeof value === "string") {
    if (/\p{L}/u.test(value) && value.trim()) out.push({ path, text: value });
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => extractStrings(v, [...path, i], out));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) if (!SKIP_KEYS.has(k)) extractStrings(v, [...path, k], out);
  }
  return out;
}

export function applyStrings<T extends Json>(value: T, items: { path: (string | number)[]; text: string }[]): T {
  const copy = JSON.parse(JSON.stringify(value)) as Json;
  for (const { path, text } of items) {
    let node = copy as Record<string | number, Json>;
    for (const p of path.slice(0, -1)) node = node[p] as Record<string | number, Json>;
    node[path[path.length - 1]!] = text;
  }
  return copy as T;
}

export type Translator = (strings: string[], from: string, to: string, context: string) => Promise<string[]>;

const resultSchema = z.object({ translations: z.array(z.object({ id: z.number().int(), text: z.string() })) });

/** Default translator: one Claude request with structured output. */
const claudeTranslator: Translator = async (strings, from, to, context) => {
  const client = new Anthropic();
  const numbered = strings.map((text, id) => ({ id, text }));
  const stream = client.beta.messages.stream({
    model: AI_MODEL,
    max_tokens: 64000,
    // On a safety decline the API retries on a fallback model inside the same call.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort: "medium",
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: { translations: { type: "array", items: { type: "object", properties: { id: { type: "integer" }, text: { type: "string" } }, required: ["id", "text"], additionalProperties: false } } },
          required: ["translations"],
          additionalProperties: false,
        },
      },
    },
    system:
      `You translate website content for Fermeditech, a Dutch supplier of medical oxygen equipment (concentrators, maintenance, rental, holiday oxygen delivery). ` +
      `Translate from ${LANG_NAME[from] ?? from} to ${LANG_NAME[to] ?? to}. Keep the meaning exact: this is medical and safety information, so never add, soften or omit claims, numbers, units, warnings or conditions. ` +
      `Keep HTML tags and attributes exactly as they are and translate only the text between them. Keep product names, brand names, model numbers, phone numbers and e-mail addresses unchanged. ` +
      `Use the formal register for Dutch (u) and a clear, friendly tone. Return one translation for every id.`,
    messages: [{ role: "user", content: `Context: ${context}\n\nStrings to translate (JSON):\n${JSON.stringify(numbered)}` }],
  });
  const message = await stream.finalMessage();
  if (message.stop_reason === "refusal") throw new AppError(422, "AI_REFUSED", "The translation service declined this content. Please translate it manually.");
  if (message.stop_reason === "max_tokens") throw new AppError(422, "AI_TOO_LONG", "The content is too long to translate in one go. Translate it in parts or manually.");
  const textBlock = message.content.find((b) => b.type === "text");
  const parsed = resultSchema.safeParse(JSON.parse(textBlock && "text" in textBlock ? textBlock.text : "{}"));
  if (!parsed.success) throw new AppError(502, "AI_BAD_OUTPUT", "The translation could not be read. Please try again.");
  const byId = new Map(parsed.data.translations.map((t) => [t.id, t.text]));
  if (strings.some((_, i) => !byId.get(i)?.trim())) throw new AppError(502, "AI_INCOMPLETE", "The translation was incomplete. Please try again.");
  return strings.map((_, i) => byId.get(i)!);
};

let translator: Translator = claudeTranslator;
/** Tests replace the translator; production always uses Claude. */
export function setTranslator(t: Translator | null) { translator = t ?? claudeTranslator; }

export async function assertAiAvailable() {
  const features = (await getSettingsMap(["features"])).features ?? {};
  if (!features.aiAssistance) throw new AppError(403, "FEATURE_DISABLED", "AI assistance is switched off (Settings → Features).");
  if (translator === claudeTranslator && !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    throw new AppError(503, "AI_NOT_CONFIGURED", "No AI provider is configured. Set ANTHROPIC_API_KEY on the server.");
  }
}

/** Translates every human-readable string in `content`; returns the same structure. */
export async function translateContent<T extends Json>(content: T, from: string, to: string, context: string): Promise<T> {
  const items = extractStrings(content);
  if (!items.length) return content;
  try {
    const out = await translator(items.map((i) => i.text), from, to, context);
    return applyStrings(content, items.map((i, n) => ({ path: i.path, text: out[n]! })));
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (e instanceof Anthropic.RateLimitError) throw new AppError(429, "AI_BUSY", "The translation service is busy. Please try again in a minute.");
    if (e instanceof Anthropic.AuthenticationError) throw new AppError(503, "AI_NOT_CONFIGURED", "The AI provider rejected the configured credentials.");
    if (e instanceof Anthropic.APIError) throw new AppError(502, "AI_ERROR", `The translation service returned an error (${e.status ?? "network"}).`);
    throw e;
  }
}

/** For the admin UI: whether to offer the AI button at all. */
export async function aiAvailable() {
  try { await assertAiAvailable(); return true; } catch { return false; }
}

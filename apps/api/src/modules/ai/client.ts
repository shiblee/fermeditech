// Shared Claude helper for structured (JSON) answers: activity e-mail insights, unit/product history
// summaries, plain-language questions and the weekly manufacturer digest.
//
// Rules for callers:
//  - Only send facts the reader is allowed to see. Customer names, addresses and contact details are never
//    sent: customers appear as their pseudonymous reference (CUS-2026-000042) and city.
//  - AI output is advisory. Every e-mail and screen also shows the plain facts, so nothing depends on the AI.
//  - Off unless the `aiAssistance` feature switch is on and ANTHROPIC_API_KEY is set; callers that run in the
//    background use aiEnabled() and skip the AI part quietly.
import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { AppError } from "../../core/errors.js";
import { getSettingsMap } from "../settings/service.js";
import { AI_MODEL } from "./translate.js";

export type AiTask = "activity" | "summary" | "ask" | "digest";
export interface AiRequest<T> {
  task: AiTask;
  system: string;
  prompt: string;
  /** JSON schema for structured output (objects need additionalProperties: false). */
  jsonSchema: Record<string, unknown>;
  parse: z.ZodType<T>;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}

/** Tests replace the responder: (task, prompt) → the JSON object the model would return. */
export type AiResponder = (task: AiTask, prompt: string) => Promise<unknown>;
let responder: AiResponder | null = null;
export function setAiResponder(r: AiResponder | null) { responder = r; }

const credentials = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

/** Whether AI features are on (feature switch + credentials or a test responder). */
export async function aiEnabled() {
  const features = (await getSettingsMap(["features"])).features ?? {};
  return Boolean(features.aiAssistance) && (responder !== null || credentials());
}

export async function assertAiEnabled() {
  const features = (await getSettingsMap(["features"])).features ?? {};
  if (!features.aiAssistance) throw new AppError(403, "FEATURE_DISABLED", "AI assistance is switched off (Settings → Features).");
  if (!responder && !credentials()) throw new AppError(503, "AI_NOT_CONFIGURED", "No AI provider is configured. Set ANTHROPIC_API_KEY on the server.");
}

const PREAMBLE =
  "You work for Fermeditech, a Dutch supplier of medical oxygen equipment (concentrators, rental, maintenance, holiday oxygen). " +
  "You only use the facts given to you; when the facts do not answer something, say so plainly instead of guessing. " +
  "Never invent people, dates, numbers or causes. Customers are identified only by a reference such as CUS-2026-000042; never speculate about who they are. " +
  "Write in clear, plain language for busy professionals. ";

export async function aiJson<T>(req: AiRequest<T>): Promise<T> {
  let raw: unknown;
  try {
    if (responder) raw = await responder(req.task, req.prompt);
    else {
      const client = new Anthropic();
      const stream = client.beta.messages.stream({
        model: AI_MODEL,
        max_tokens: req.maxTokens ?? 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: req.effort ?? "low", format: { type: "json_schema", schema: req.jsonSchema } },
        system: PREAMBLE + req.system,
        messages: [{ role: "user", content: req.prompt }],
      });
      const message = await stream.finalMessage();
      if (message.stop_reason === "refusal") throw new AppError(422, "AI_REFUSED", "The AI assistant declined this request.");
      if (message.stop_reason === "max_tokens") throw new AppError(422, "AI_TOO_LONG", "The answer was too long. Please ask a narrower question.");
      const text = message.content.find((b) => b.type === "text");
      raw = JSON.parse(text && "text" in text ? text.text : "{}");
    }
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (e instanceof SyntaxError) throw new AppError(502, "AI_BAD_OUTPUT", "The AI answer could not be read. Please try again.");
    if (e instanceof Anthropic.RateLimitError) throw new AppError(429, "AI_BUSY", "The AI assistant is busy. Please try again in a minute.");
    if (e instanceof Anthropic.AuthenticationError) throw new AppError(503, "AI_NOT_CONFIGURED", "The AI provider rejected the configured credentials.");
    if (e instanceof Anthropic.APIError) throw new AppError(502, "AI_ERROR", `The AI assistant returned an error (${e.status ?? "network"}).`);
    throw e;
  }
  const parsed = req.parse.safeParse(raw);
  if (!parsed.success) throw new AppError(502, "AI_BAD_OUTPUT", "The AI answer could not be read. Please try again.");
  return parsed.data;
}

/** For background work (e-mails, digests): the AI part is optional and its failure never blocks the facts. */
export async function aiOptional<T>(req: AiRequest<T>): Promise<T | null> {
  if (!(await aiEnabled())) return null;
  try { return await aiJson(req); } catch (e) { console.warn(`[ai] ${req.task} skipped:`, e instanceof Error ? e.message : e); return null; }
}

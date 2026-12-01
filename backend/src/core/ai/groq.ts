import Groq, { APIConnectionError, APIConnectionTimeoutError, APIError } from "groq-sdk";
import { groqApiKey } from "./config.js";

// Server-side Groq client. Retries are handled by the evaluation queue
// (core/ai/queue.ts), so the SDK itself makes a single attempt per call.

const REQUEST_TIMEOUT_MS = 60_000;

export type AiErrorKind =
  | "not_configured"
  | "auth"
  | "rate_limit"
  | "timeout"
  | "network"
  | "bad_request"
  | "server"
  | "invalid_response";

const RETRYABLE: AiErrorKind[] = ["rate_limit", "timeout", "network", "server", "invalid_response"];

export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    message: string,
    readonly retryAfterMs?: number,
    readonly status?: number,
  ) {
    super(message);
  }

  get retryable() {
    return RETRYABLE.includes(this.kind);
  }
}

let cached: { key: string; client: Groq } | null = null;

function client() {
  const apiKey = groqApiKey();
  if (!apiKey) throw new AiError("not_configured", "AI evaluation isn't configured (GROQ_API_KEY is missing).");
  if (!cached || cached.key !== apiKey)
    cached = {
      key: apiKey,
      client: new Groq({
        apiKey,
        // Only for tests or a proxy; normally Groq's own endpoint.
        baseURL: process.env.GROQ_BASE_URL || undefined,
        timeout: REQUEST_TIMEOUT_MS,
        maxRetries: 0,
      }),
    };
  return cached.client;
}

/** Milliseconds from Retry-After / retry-after-ms response headers. */
function retryAfter(headers: Headers | undefined) {
  const ms = Number(headers?.get?.("retry-after-ms"));
  if (Number.isFinite(ms) && ms > 0) return ms;
  const value = headers?.get?.("retry-after");
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}

/** The provider's own message, without request details. */
function providerMessage(error: APIError) {
  const body = error.error as { message?: unknown; error?: { message?: unknown } } | undefined;
  const text = body?.error?.message ?? body?.message ?? error.message;
  return String(text ?? "").replace(/\s+/g, " ").slice(0, 300);
}

export function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof APIConnectionTimeoutError) return new AiError("timeout", "The AI provider didn't respond in time.");
  if (error instanceof APIConnectionError) return new AiError("network", "Couldn't reach the AI provider (network error).");
  if (error instanceof APIError) {
    const status = error.status ?? 0;
    const detail = providerMessage(error);
    if (status === 401 || status === 403)
      return new AiError("auth", `The Groq API key was rejected (${status}). Check GROQ_API_KEY.`, undefined, status);
    if (status === 429) return new AiError("rate_limit", `Rate limit reached: ${detail}`, retryAfter(error.headers as Headers | undefined), status);
    if (status === 404) return new AiError("bad_request", `Model or endpoint not found: ${detail}`, undefined, status);
    // The model produced JSON that failed validation: worth another try.
    if (status === 400 && /json_validate_failed|failed to generate json|output_parse_failed/i.test(detail))
      return new AiError("invalid_response", `The model returned invalid JSON: ${detail}`, undefined, status);
    if (status >= 500) return new AiError("server", `AI provider error (${status}): ${detail}`, undefined, status);
    return new AiError("bad_request", `AI request rejected (${status}): ${detail}`, undefined, status);
  }
  return new AiError("network", error instanceof Error ? error.message.slice(0, 300) : "Unknown AI error");
}

export type JsonSchema = { name: string; schema: Record<string, unknown> };

export type ChatResult = {
  content: string;
  model: string;
  latencyMs: number;
  usage: { promptTokens: number | null; completionTokens: number | null; totalTokens: number | null };
};

type Variant = { schema: boolean; reasoning: boolean };
// Request options known to work per model: strict JSON schema and reasoning
// effort are tried first and dropped if the model rejects them.
const workingVariant = new Map<string, Variant>();

/**
 * One chat completion that must return a JSON object. Structured output
 * (JSON schema) is used when the model supports it, else JSON mode.
 */
export async function chatJson(options: {
  model: string;
  system: string;
  user: string;
  schema?: JsonSchema;
  maxTokens: number;
  reasoningEffort?: "low" | "medium" | "high";
}): Promise<ChatResult> {
  let variant: Variant = workingVariant.get(options.model) ?? { schema: Boolean(options.schema), reasoning: Boolean(options.reasoningEffort) };

  for (;;) {
    const started = Date.now();
    try {
      const response = await client().chat.completions.create({
        model: options.model,
        temperature: 0.1,
        max_completion_tokens: options.maxTokens,
        messages: [
          { role: "system", content: options.system },
          { role: "user", content: options.user },
        ],
        response_format:
          variant.schema && options.schema
            ? { type: "json_schema", json_schema: { name: options.schema.name, schema: options.schema.schema, strict: true } }
            : { type: "json_object" },
        ...(variant.reasoning && options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
      });
      workingVariant.set(options.model, variant);

      const choice = response.choices?.[0];
      const content = choice?.message?.content?.trim() ?? "";
      if (!content)
        throw new AiError(
          "invalid_response",
          choice?.finish_reason === "length" ? "The model ran out of output tokens before answering." : "The model returned an empty response.",
        );
      return {
        content,
        model: response.model || options.model,
        latencyMs: Date.now() - started,
        usage: {
          promptTokens: response.usage?.prompt_tokens ?? null,
          completionTokens: response.usage?.completion_tokens ?? null,
          totalTokens: response.usage?.total_tokens ?? null,
        },
      };
    } catch (raw) {
      const error = toAiError(raw);
      // Fall back to plainer requests if the model doesn't support an option.
      if (error.kind === "bad_request" && error.status === 400) {
        if (variant.schema && /response_format|json_schema|schema|strict/i.test(error.message)) {
          variant = { ...variant, schema: false };
          continue;
        }
        if (variant.reasoning && /reasoning/i.test(error.message)) {
          variant = { ...variant, reasoning: false };
          continue;
        }
      }
      throw error;
    }
  }
}

/** A tiny request that proves the key, model and JSON output all work. */
export async function testConnection(model: string) {
  const result = await chatJson({
    model,
    system: 'You are a connection check. Reply with exactly this JSON object: {"ok": true}',
    user: "ping",
    maxTokens: 300,
    reasoningEffort: "low",
  });
  let ok = false;
  try {
    ok = JSON.parse(result.content)?.ok === true;
  } catch {
    ok = false;
  }
  if (!ok) throw new AiError("invalid_response", "Connected, but the model didn't return the expected JSON.");
  return { model: result.model, latencyMs: result.latencyMs, totalTokens: result.usage.totalTokens };
}

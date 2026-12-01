import { db } from "../shared.js";

// AI evaluation settings. The provider is Groq; the API key comes only from
// the environment and is never stored, logged or returned by the API.

export const AI_PROVIDER = "groq";
export const AI_PROVIDER_LABEL = "Groq";
export const DEFAULT_MODEL = "openai/gpt-oss-120b";

/** The Groq API key: GROQ_API_KEY, or a Groq key (gsk_...) placed in OPENAI_API_KEY. */
export function groqApiKey(): string | null {
  const key = process.env.GROQ_API_KEY?.trim();
  if (key) return key;
  const legacy = process.env.OPENAI_API_KEY?.trim();
  return legacy?.startsWith("gsk_") ? legacy : null;
}

/** Name of the environment variable the key was read from. */
export function groqKeySource() {
  if (process.env.GROQ_API_KEY?.trim()) return "GROQ_API_KEY";
  return groqApiKey() ? "OPENAI_API_KEY" : null;
}

/** Enough of the key to recognise it ("gsk_••••••••3f9a"), never enough to use it. */
export function maskKey(key: string) {
  const prefix = key.startsWith("gsk_") ? "gsk_" : "";
  return `${prefix}${"•".repeat(8)}${key.length > 12 ? key.slice(-4) : ""}`;
}

export const environmentModel = () => process.env.GROQ_MODEL?.trim() || DEFAULT_MODEL;

export async function getAiSettings() {
  const row = await db.aiSettings.findUnique({ where: { id: "default" } });
  return {
    enabled: row?.enabled ?? true,
    autoEvaluate: row?.autoEvaluate ?? true,
    // The model used: the saved override, else GROQ_MODEL, else the default.
    model: row?.model?.trim() || environmentModel(),
    modelOverride: row?.model?.trim() || null,
    row,
  };
}

/** Whether AI evaluation can run right now, and if not, why. */
export async function aiAvailability() {
  const settings = await getAiSettings();
  const configured = Boolean(groqApiKey());
  const reason = !configured
    ? "AI evaluation isn't configured: add GROQ_API_KEY to the backend .env file and restart the server."
    : !settings.enabled
      ? "AI evaluation is turned off (Settings → AI Configuration)."
      : null;
  return { ...settings, configured, available: !reason, reason };
}

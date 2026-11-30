import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./shared.js";

// Exam security policy: global settings (ExamSecuritySettings) that an exam
// may replace with its own (Exam.security). Everything here is enforced or
// detected in the browser except where noted; browsers cannot stop OS-level
// screenshots or screen recording, so those options only deter.

export const policySchema = z.object({
  copyPasteProtection: z.boolean(),
  contextMenuProtection: z.boolean(),
  screenshotDeterrence: z.boolean(),
  watermark: z.boolean(),
  requireFullscreen: z.boolean(),
  detectTabSwitch: z.boolean(),
  allowDesktop: z.boolean(),
  allowMobile: z.boolean(),
  allowTablet: z.boolean(),
  maxViolations: z.number().int().min(0, "Allowed violations can't be negative").max(50, "Allowed violations can be at most 50"),
  autoSubmit: z.boolean(),
  warningMessage: z.string().trim().min(1, "Enter a warning message").max(1000),
}).refine((p) => p.allowDesktop || p.allowMobile || p.allowTablet, {
  message: "Allow at least one type of device",
  path: ["allowDesktop"],
});

export type ExamPolicy = z.infer<typeof policySchema>;

export const DEFAULT_POLICY: ExamPolicy = {
  copyPasteProtection: true,
  contextMenuProtection: true,
  screenshotDeterrence: true,
  watermark: true,
  requireFullscreen: true,
  detectTabSwitch: true,
  allowDesktop: true,
  allowMobile: true,
  allowTablet: true,
  maxViolations: 3,
  autoSubmit: true,
  warningMessage:
    "Leaving the exam screen is recorded as a violation. Stay on this page until you submit your exam.",
};

const POLICY_KEYS = Object.keys(DEFAULT_POLICY) as (keyof ExamPolicy)[];

const pick = (source: Record<string, unknown>): ExamPolicy =>
  Object.fromEntries(POLICY_KEYS.map((k) => [k, source[k] ?? DEFAULT_POLICY[k]])) as ExamPolicy;

export async function globalPolicy(): Promise<ExamPolicy> {
  const row = await db.examSecuritySettings.findUnique({ where: { id: "default" } });
  return row ? pick(row) : DEFAULT_POLICY;
}

/** The exam's own settings when it has them, otherwise the global ones. */
export async function policyFor(exam: { security: Prisma.JsonValue | null }): Promise<ExamPolicy> {
  if (exam.security && typeof exam.security === "object" && !Array.isArray(exam.security)) {
    const parsed = policySchema.safeParse(pick(exam.security as Record<string, unknown>));
    if (parsed.success) return parsed.data;
  }
  return globalPolicy();
}

/** Whether the policy lets this kind of device take the exam. */
export function deviceAllowed(policy: ExamPolicy, deviceType: string) {
  if (deviceType === "Mobile") return policy.allowMobile;
  if (deviceType === "Tablet") return policy.allowTablet;
  return policy.allowDesktop;
}

// Events the exam page reports. Leaving the exam counts towards the limit;
// blocked actions (copy, paste, right-click...) were prevented, so they are
// recorded for the report without counting.
export const COUNTED_VIOLATIONS = [
  "TAB_HIDDEN",
  "WINDOW_BLUR",
  "FULLSCREEN_EXIT",
  "SCREENSHOT_KEY",
  "CONCURRENT_SESSION",
] as const;

export const RECORDED_EVENTS = [
  "COPY_BLOCKED",
  "PASTE_BLOCKED",
  "CUT_BLOCKED",
  "CONTEXT_MENU_BLOCKED",
  "DRAG_BLOCKED",
  "PRINT_BLOCKED",
  "SHORTCUT_BLOCKED",
  "PAGE_RELOAD",
  "OFFLINE",
] as const;

export const VIOLATION_TYPES = [...COUNTED_VIOLATIONS, ...RECORDED_EVENTS] as const;
export type ViolationType = (typeof VIOLATION_TYPES)[number];

/** Whether an event counts under this policy (switching only if detected). */
export function countsAsViolation(type: ViolationType, policy: ExamPolicy) {
  if (type === "TAB_HIDDEN" || type === "WINDOW_BLUR") return policy.detectTabSwitch;
  if (type === "FULLSCREEN_EXIT") return policy.requireFullscreen;
  if (type === "SCREENSHOT_KEY") return policy.screenshotDeterrence;
  return type === "CONCURRENT_SESSION";
}

import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { db, auth, roles, wrap, z } from "../core/shared.js";
import { audit } from "../core/audit.js";
import { HttpError } from "../core/errors.js";
import { paged, pageParams } from "../core/pagination.js";
import {
  AI_PROVIDER,
  AI_PROVIDER_LABEL,
  aiAvailability,
  environmentModel,
  groqApiKey,
  groqKeySource,
  maskKey,
} from "../core/ai/config.js";
import { htmlToText } from "../core/ai/evaluator.js";
import { testConnection, toAiError } from "../core/ai/groq.js";
import { enqueueAnswerEvaluation, recomputeScore } from "../core/ai/queue.js";

const router = Router();

// Reviewing exams: the same roles as grading. Configuration: administrators.
const reviewers = [auth, roles("ADMIN", "HR", "REVIEWER")];
const adminOnly = [auth, roles("ADMIN")];

const ENQUEUE_ERRORS = {
  busy: [409, "This answer is already being evaluated"],
  not_descriptive: [400, "Only written (descriptive) answers are evaluated by AI"],
  no_answer: [400, "Unanswered questions get 0 marks without AI evaluation"],
} as const;

// --- reviewing --------------------------------------------------------------------

/** Whether AI evaluation is available, for the review screens. */
router.get(
  "/api/admin/ai/status",
  ...reviewers,
  wrap(async (_req, res) => {
    const a = await aiAvailability();
    res.json({ available: a.available, reason: a.reason, enabled: a.enabled, autoEvaluate: a.autoEvaluate, provider: AI_PROVIDER_LABEL, model: a.model });
  }),
);

/** Re-evaluate one descriptive answer with AI (queued). */
router.post(
  "/api/admin/answers/:id/ai-evaluate",
  ...reviewers,
  wrap(async (req, res) => {
    const availability = await aiAvailability();
    if (!availability.available) throw new HttpError(409, availability.reason!);
    const outcome = await enqueueAnswerEvaluation(String(req.params.id), "MANUAL", req.user!.id);
    if (outcome !== "queued") {
      const exists = await db.answer.count({ where: { id: String(req.params.id) } });
      if (!exists) throw new HttpError(404, "Answer not found");
      const [status, message] = ENQUEUE_ERRORS[outcome];
      throw new HttpError(status, message);
    }
    res.status(202).json({ status: "PENDING", message: "Queued for AI evaluation" });
  }),
);

/** Approves an answer's AI-suggested marks as its final marks. */
async function approveSuggestion(answerId: string, reviewerId: string, feedback?: string) {
  const answer = await db.answer.findUnique({
    where: { id: answerId },
    select: {
      id: true,
      attemptId: true,
      aiStatus: true,
      aiSuggestedMarks: true,
      question: { select: { type: true, marks: true } },
      attempt: { select: { status: true } },
    },
  });
  if (!answer) throw new HttpError(404, "Answer not found");
  if (answer.question.type !== "DESCRIPTIVE") throw new HttpError(400, "Only written answers have AI suggestions");
  if (!["SUBMITTED", "REVIEWED"].includes(answer.attempt.status)) throw new HttpError(400, "This exam hasn't been submitted");
  if (answer.aiSuggestedMarks === null || !["COMPLETED", "SKIPPED"].includes(answer.aiStatus ?? ""))
    throw new HttpError(400, "There is no AI suggestion to approve yet");

  await db.answer.update({
    where: { id: answer.id },
    data: {
      awardedMarks: Math.min(answer.aiSuggestedMarks, answer.question.marks),
      marksSource: answer.aiStatus === "SKIPPED" ? "AUTO" : "AI",
      reviewedAt: new Date(),
      reviewedById: reviewerId,
      ...(feedback !== undefined ? { feedback } : {}),
    },
  });
  return answer.attemptId;
}

/** Changing marks re-opens a published result for review (as manual marking does). */
async function afterMarksChanged(attemptId: string) {
  const score = await recomputeScore(attemptId);
  await db.examAttempt.update({ where: { id: attemptId }, data: { status: "SUBMITTED" } });
  return score;
}

router.post(
  "/api/admin/answers/:id/approve",
  ...reviewers,
  wrap(async (req, res) => {
    const { feedback } = z.object({ feedback: z.string().max(5000).optional() }).parse(req.body ?? {});
    const attemptId = await approveSuggestion(String(req.params.id), req.user!.id, feedback);
    res.json({ score: await afterMarksChanged(attemptId) });
  }),
);

/** Approves every AI suggestion of an attempt that hasn't been approved yet. */
router.post(
  "/api/admin/attempts/:id/approve-ai",
  ...reviewers,
  wrap(async (req, res) => {
    const attemptId = String(req.params.id);
    const pending = await db.answer.findMany({
      where: { attemptId, awardedMarks: null, aiStatus: "COMPLETED", aiSuggestedMarks: { not: null }, question: { type: "DESCRIPTIVE" } },
      select: { id: true },
    });
    for (const answer of pending) await approveSuggestion(answer.id, req.user!.id);
    const score = pending.length ? await afterMarksChanged(attemptId) : await recomputeScore(attemptId);
    res.json({ approved: pending.length, score });
  }),
);

// --- settings ---------------------------------------------------------------------

async function usageStats() {
  const day = new Date(Date.now() - 24 * 3600_000);
  const month = new Date(Date.now() - 30 * 24 * 3600_000);
  const [byStatus, totals, completed, last30, last24, latest] = await Promise.all([
    db.aiEvaluation.groupBy({ by: ["status"], _count: { _all: true } }),
    db.aiEvaluation.aggregate({ _sum: { promptTokens: true, completionTokens: true, totalTokens: true, attempts: true } }),
    db.aiEvaluation.aggregate({ where: { status: "COMPLETED" }, _avg: { latencyMs: true } }),
    db.aiEvaluation.aggregate({ where: { createdAt: { gte: month } }, _count: { _all: true }, _sum: { totalTokens: true } }),
    db.aiEvaluation.aggregate({ where: { createdAt: { gte: day } }, _count: { _all: true }, _sum: { totalTokens: true } }),
    db.aiEvaluation.findFirst({ where: { status: "COMPLETED" }, orderBy: { completedAt: "desc" }, select: { completedAt: true } }),
  ]);
  const count = (status: string) => byStatus.find((g) => g.status === status)?._count._all ?? 0;
  return {
    evaluations: byStatus.reduce((n, g) => n + g._count._all, 0),
    completed: count("COMPLETED"),
    failed: count("FAILED"),
    queued: count("PENDING") + count("PROCESSING"),
    apiRequests: totals._sum.attempts ?? 0,
    promptTokens: totals._sum.promptTokens ?? 0,
    completionTokens: totals._sum.completionTokens ?? 0,
    totalTokens: totals._sum.totalTokens ?? 0,
    averageLatencyMs: completed._avg.latencyMs ? Math.round(completed._avg.latencyMs) : null,
    last24Hours: { evaluations: last24._count._all, tokens: last24._sum.totalTokens ?? 0 },
    last30Days: { evaluations: last30._count._all, tokens: last30._sum.totalTokens ?? 0 },
    lastEvaluatedAt: latest?.completedAt ?? null,
  };
}

/** Settings as the admin UI sees them: the key itself is never included. */
async function settingsView() {
  const a = await aiAvailability();
  const key = groqApiKey();
  return {
    provider: AI_PROVIDER,
    providerLabel: AI_PROVIDER_LABEL,
    enabled: a.enabled,
    autoEvaluate: a.autoEvaluate,
    model: a.model,
    modelOverride: a.modelOverride,
    defaultModel: environmentModel(),
    apiKey: { configured: Boolean(key), masked: key ? maskKey(key) : null, source: groqKeySource() },
    available: a.available,
    reason: a.reason,
    lastTest: a.row?.lastTestAt ? { at: a.row.lastTestAt, ok: a.row.lastTestOk, detail: a.row.lastTestDetail } : null,
    updatedAt: a.row?.updatedAt ?? null,
    usage: await usageStats(),
  };
}

router.get(
  "/api/admin/settings/ai",
  ...adminOnly,
  wrap(async (_req, res) => res.json(await settingsView())),
);

router.put(
  "/api/admin/settings/ai",
  ...adminOnly,
  wrap(async (req, res) => {
    const d = z
      .object({
        enabled: z.boolean(),
        autoEvaluate: z.boolean(),
        // Empty: use GROQ_MODEL or the default model.
        model: z
          .string()
          .trim()
          .max(100, "Model name is too long")
          .regex(/^[A-Za-z0-9._:/-]*$/, "Model names can only contain letters, numbers, dots, dashes, colons and slashes")
          .nullable()
          .optional(),
      })
      .parse(req.body);
    const data = { enabled: d.enabled, autoEvaluate: d.autoEvaluate, model: d.model || null, updatedById: req.user!.id };
    await db.aiSettings.upsert({ where: { id: "default" }, create: { id: "default", ...data }, update: data });
    await audit(req, "settings.ai.updated", { entity: "AiSettings", entityId: "default", details: { enabled: d.enabled, autoEvaluate: d.autoEvaluate, model: data.model } });
    res.json(await settingsView());
  }),
);

/** Sends a tiny request to Groq with the configured key and model. */
router.post(
  "/api/admin/settings/ai/test",
  ...adminOnly,
  wrap(async (req, res) => {
    const { model } = await aiAvailability();
    if (!groqApiKey()) throw new HttpError(400, "Add GROQ_API_KEY to the backend .env file and restart the server, then test again.");

    let result: { ok: boolean; message: string; latencyMs?: number; model: string };
    try {
      const r = await testConnection(model);
      result = { ok: true, model: r.model, latencyMs: r.latencyMs, message: `Connected to ${AI_PROVIDER_LABEL} (${r.model}) in ${r.latencyMs} ms.` };
    } catch (raw) {
      result = { ok: false, model, message: toAiError(raw).message };
    }

    const data = { lastTestAt: new Date(), lastTestOk: result.ok, lastTestDetail: result.message };
    await db.aiSettings.upsert({ where: { id: "default" }, create: { id: "default", ...data }, update: data });
    await audit(req, "settings.ai.tested", { entity: "AiSettings", entityId: "default", details: { ok: result.ok, model } });
    res.status(result.ok ? 200 : 502).json(result);
  }),
);

/** Failed evaluations, newest first. */
router.get(
  "/api/admin/settings/ai/failures",
  ...adminOnly,
  wrap(async (req, res) => {
    const params = pageParams(req);
    const where: Prisma.AiEvaluationWhereInput = { status: "FAILED" };
    const [rows, total] = await Promise.all([
      db.aiEvaluation.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: params.skip,
        take: params.take,
        include: {
          answer: {
            select: {
              aiStatus: true,
              question: { select: { prompt: true } },
              attempt: { select: { id: true, exam: { select: { title: true } }, user: { select: { name: true } } } },
            },
          },
        },
      }),
      db.aiEvaluation.count({ where }),
    ]);
    const items = rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      trigger: r.trigger,
      attempts: r.attempts,
      model: r.model,
      error: r.lastError,
      examTitle: r.answer.attempt.exam.title,
      candidateName: r.answer.attempt.user.name,
      question: htmlToText(r.answer.question.prompt).slice(0, 160),
      // Only the latest failure of an answer can be retried.
      canRetry: r.answer.aiStatus === "FAILED",
    }));
    res.json(paged(items, total, params));
  }),
);

router.post(
  "/api/admin/ai-evaluations/:id/retry",
  ...adminOnly,
  wrap(async (req, res) => {
    const evaluation = await db.aiEvaluation.findUnique({ where: { id: String(req.params.id) }, select: { answerId: true } });
    if (!evaluation) throw new HttpError(404, "Evaluation not found");
    const availability = await aiAvailability();
    if (!availability.available) throw new HttpError(409, availability.reason!);
    const outcome = await enqueueAnswerEvaluation(evaluation.answerId, "RETRY", req.user!.id);
    if (outcome !== "queued") {
      const [status, message] = ENQUEUE_ERRORS[outcome];
      throw new HttpError(status, message);
    }
    res.status(202).json({ message: "Queued for AI evaluation" });
  }),
);

export default router;

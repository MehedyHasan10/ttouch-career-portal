import type { AiEvaluation, Prisma } from "@prisma/client";
import { db } from "../shared.js";
import { aiAvailability } from "./config.js";
import { evaluateDescriptiveAnswer } from "./evaluator.js";
import { AiError, toAiError } from "./groq.js";

// AI evaluation queue. Each request is an AiEvaluation row processed by a
// background worker, so exam submission never waits on (or fails because of)
// the AI provider. Only DESCRIPTIVE answers are ever queued or sent.

const POLL_MS = 5000;
// Requests in flight at once (keeps us under Groq's per-minute limits).
const CONCURRENCY = 2;
// Delay before retry n after a failed attempt (timeouts, 5xx, invalid output).
const RETRY_DELAYS_MS = [30_000, 2 * 60_000, 10 * 60_000];
// Rate limited: wait at least this long, and give up past the longest wait.
const MIN_RATE_LIMIT_WAIT_MS = 10_000;
const MAX_RATE_LIMIT_WAIT_MS = 60 * 60_000;
// A request left PROCESSING longer than this (server stopped) is retried.
const STALE_LOCK_MS = 5 * 60_000;

export type EvaluationTrigger = "AUTO" | "MANUAL" | "RETRY";

const NO_ANSWER_FEEDBACK = "No answer was submitted, so 0 marks were assigned without AI evaluation.";

const isBlank = (text: string | null | undefined) => !text || !text.trim();

/**
 * Makes sure every descriptive question of a submitted attempt has an answer
 * row, and gives unanswered ones 0 marks (approved automatically, no AI call).
 * Returns the answered descriptive answers.
 */
export async function prepareDescriptiveAnswers(attemptId: string) {
  const attempt = await db.examAttempt.findUnique({
    where: { id: attemptId },
    select: { status: true, exam: { select: { questions: { where: { type: "DESCRIPTIVE" }, select: { id: true } } } } },
  });
  if (!attempt || !["SUBMITTED", "REVIEWED"].includes(attempt.status)) return [];
  // Published results are never changed automatically.
  const editable = attempt.status === "SUBMITTED";

  for (const question of editable ? attempt.exam.questions : [])
    await db.answer.upsert({
      where: { attemptId_questionId: { attemptId, questionId: question.id } },
      create: { attemptId, questionId: question.id },
      update: {},
    });

  const answers = await db.answer.findMany({
    where: { attemptId, question: { type: "DESCRIPTIVE" } },
    select: { id: true, textAnswer: true, aiStatus: true, awardedMarks: true },
  });

  const unanswered = editable ? answers.filter((a) => isBlank(a.textAnswer) && a.aiStatus !== "SKIPPED") : [];
  for (const answer of unanswered)
    await db.answer.update({
      where: { id: answer.id },
      data: {
        aiStatus: "SKIPPED",
        aiSuggestedMarks: 0,
        aiFeedback: NO_ANSWER_FEEDBACK,
        aiCorrectPoints: [],
        aiMissingPoints: [],
        aiFlags: [],
        aiError: null,
        aiEvaluatedAt: new Date(),
        // Nothing to judge: zero is final unless a reviewer changes it.
        ...(answer.awardedMarks === null ? { awardedMarks: 0, marksSource: "AUTO" } : {}),
      },
    });
  if (unanswered.length) await recomputeScore(attemptId);

  return answers.filter((a) => !isBlank(a.textAnswer));
}

/** Total of the final marks (MCQ marks + approved descriptive marks). */
export async function recomputeScore(attemptId: string) {
  const total = await db.answer.aggregate({ where: { attemptId }, _sum: { awardedMarks: true } });
  const score = total._sum.awardedMarks ?? 0;
  await db.examAttempt.update({ where: { id: attemptId }, data: { score } });
  return score;
}

/**
 * Queues one descriptive answer. Returns "queued", or "busy" if it is already
 * queued or being evaluated (duplicate requests are ignored).
 */
export async function enqueueAnswerEvaluation(answerId: string, trigger: EvaluationTrigger, requestedById?: string | null) {
  const answer = await db.answer.findUnique({
    where: { id: answerId },
    select: { textAnswer: true, question: { select: { type: true } } },
  });
  if (!answer || answer.question.type !== "DESCRIPTIVE") return "not_descriptive" as const;
  if (isBlank(answer.textAnswer)) return "no_answer" as const;

  const { model } = await aiAvailability();
  // Atomic: only one request can move the answer into PENDING.
  const claimed = await db.answer.updateMany({
    where: { id: answerId, OR: [{ aiStatus: null }, { aiStatus: { notIn: ["PENDING", "PROCESSING"] } }] },
    data: { aiStatus: "PENDING", aiError: null },
  });
  if (!claimed.count) return "busy" as const;

  await db.aiEvaluation.create({ data: { answerId, trigger, requestedById: requestedById ?? null, model } });
  kickAiQueue();
  return "queued" as const;
}

/**
 * Prepares a submitted attempt (zero for unanswered questions) and queues its
 * answered descriptive questions when AI evaluation is available.
 */
export async function queueAttemptEvaluation(attemptId: string, trigger: EvaluationTrigger, requestedById?: string | null) {
  const answered = await prepareDescriptiveAnswers(attemptId);
  const availability = await aiAvailability();
  const summary = { queued: 0, busy: 0, unavailable: availability.reason };
  if (!availability.available) return summary;
  for (const answer of answered) {
    // Automatic runs leave already evaluated answers alone.
    if (trigger === "AUTO" && answer.aiStatus) continue;
    const outcome = await enqueueAnswerEvaluation(answer.id, trigger, requestedById);
    if (outcome === "queued") summary.queued++;
    else if (outcome === "busy") summary.busy++;
  }
  return summary;
}

/** Called after an exam is submitted. Never throws into the submission. */
export async function onAttemptSubmitted(attemptId: string) {
  const settings = await aiAvailability();
  if (settings.available && settings.autoEvaluate) await queueAttemptEvaluation(attemptId, "AUTO");
  else await prepareDescriptiveAnswers(attemptId);
}

// --- worker -----------------------------------------------------------------------

let pausedUntil = 0;

async function fail(job: AiEvaluation, error: string) {
  await db.aiEvaluation.update({ where: { id: job.id }, data: { status: "FAILED", lastError: error, lockedAt: null } });
  await db.answer.update({ where: { id: job.answerId }, data: { aiStatus: "FAILED", aiError: error } });
  console.error(`[ai] evaluation ${job.id} failed: ${error}`);
}

async function processJob(job: AiEvaluation) {
  const claimed = await db.aiEvaluation.updateMany({
    where: { id: job.id, status: "PENDING" },
    data: { status: "PROCESSING", lockedAt: new Date(), attempts: { increment: 1 } },
  });
  if (!claimed.count) return;
  const attempts = job.attempts + 1;

  const answer = await db.answer.findUnique({
    where: { id: job.answerId },
    include: {
      question: { select: { type: true, prompt: true, rubric: true, referenceAnswer: true, marks: true } },
      attempt: { select: { user: { select: { name: true, email: true, phone: true } } } },
    },
  });
  if (!answer) return; // deleted along with its evaluation

  // Never send multiple-choice content to the AI.
  if (answer.question.type !== "DESCRIPTIVE") return fail(job, "Only descriptive answers are evaluated by AI.");
  if (isBlank(answer.textAnswer)) {
    await db.aiEvaluation.update({ where: { id: job.id }, data: { status: "SKIPPED", lockedAt: null, completedAt: new Date(), suggestedMarks: 0 } });
    await db.answer.update({ where: { id: answer.id }, data: { aiStatus: "SKIPPED", aiSuggestedMarks: 0, aiFeedback: NO_ANSWER_FEEDBACK } });
    return;
  }

  const availability = await aiAvailability();
  if (!availability.available) {
    // Switched off meanwhile: put it back to wait, without using an attempt.
    await db.aiEvaluation.update({ where: { id: job.id }, data: { status: "PENDING", attempts: attempts - 1, lockedAt: null } });
    return;
  }

  await db.answer.update({ where: { id: answer.id }, data: { aiStatus: "PROCESSING" } });
  try {
    const result = await evaluateDescriptiveAnswer(
      {
        question: answer.question.prompt,
        rubric: answer.question.rubric,
        referenceAnswer: answer.question.referenceAnswer,
        maxMarks: answer.question.marks,
        answer: answer.textAnswer!,
        candidate: answer.attempt.user,
      },
      availability.model,
    );
    const now = new Date();
    await db.$transaction([
      db.aiEvaluation.update({
        where: { id: job.id },
        data: {
          status: "COMPLETED",
          lockedAt: null,
          completedAt: now,
          lastError: null,
          model: result.model,
          suggestedMarks: result.suggestedMarks,
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          totalTokens: result.usage.totalTokens,
          latencyMs: result.latencyMs,
        },
      }),
      // A suggestion only: awardedMarks changes when a reviewer approves it.
      db.answer.update({
        where: { id: answer.id },
        data: {
          aiStatus: "COMPLETED",
          aiSuggestedMarks: result.suggestedMarks,
          aiFeedback: result.feedback,
          aiCorrectPoints: result.correctPoints,
          aiMissingPoints: result.missingPoints,
          aiConfidence: result.confidence,
          aiLanguage: result.language,
          aiFlags: result.flags as Prisma.InputJsonValue,
          aiModel: result.model,
          aiEvaluatedAt: now,
          aiError: null,
        },
      }),
    ]);
  } catch (raw) {
    const error = toAiError(raw);
    if (error.kind === "rate_limit") {
      const wait = Math.max(error.retryAfterMs ?? 30_000, MIN_RATE_LIMIT_WAIT_MS);
      if (wait <= MAX_RATE_LIMIT_WAIT_MS) {
        // Pause the whole queue; rate limits don't use up the job's attempts.
        pausedUntil = Date.now() + wait;
        await requeue(job, attempts - 1, new Date(pausedUntil), error);
        return;
      }
    }
    if (error.retryable && attempts < job.maxAttempts) {
      const delay = RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)];
      await requeue(job, attempts, new Date(Date.now() + delay), error);
      return;
    }
    await fail(job, error.message);
  }
}

async function requeue(job: AiEvaluation, attempts: number, at: Date, error: AiError) {
  await db.aiEvaluation.update({
    where: { id: job.id },
    data: { status: "PENDING", attempts, nextAttemptAt: at, lockedAt: null, lastError: error.message },
  });
  await db.answer.update({ where: { id: job.answerId }, data: { aiStatus: "PENDING", aiError: `Retrying: ${error.message}` } });
  console.warn(`[ai] evaluation ${job.id} will retry at ${at.toISOString()}: ${error.message}`);
}

let running = false;
let again = false;

async function processDue() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    // Requests interrupted mid-evaluation are retried.
    const stale = await db.aiEvaluation.findMany({
      where: { status: "PROCESSING", lockedAt: { lt: new Date(Date.now() - STALE_LOCK_MS) } },
      select: { id: true, answerId: true },
    });
    for (const job of stale) {
      await db.aiEvaluation.update({ where: { id: job.id }, data: { status: "PENDING", lockedAt: null } });
      await db.answer.update({ where: { id: job.answerId }, data: { aiStatus: "PENDING" } });
    }
    // Without a key (or with AI switched off) queued requests wait.
    if (!(await aiAvailability()).available) return;
    do {
      again = false;
      if (Date.now() < pausedUntil) break;
      const due = await db.aiEvaluation.findMany({
        where: { status: "PENDING", nextAttemptAt: { lte: new Date() } },
        orderBy: { createdAt: "asc" },
        take: CONCURRENCY,
      });
      if (!due.length) break;
      await Promise.all(due.map((job) => processJob(job).catch((e) => console.error("[ai] worker error", e))));
      again = true;
    } while (again);
  } finally {
    running = false;
  }
}

export function kickAiQueue() {
  void processDue().catch((e) => console.error("[ai] queue failed", e));
}

export function startAiWorker() {
  kickAiQueue();
  setInterval(kickAiQueue, POLL_MS).unref();
}

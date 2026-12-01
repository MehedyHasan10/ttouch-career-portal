import type { Question } from "@prisma/client";
import { db } from "./shared.js";
import { HttpError } from "./errors.js";
import { notifyStaff } from "./notifications.js";
import { onAttemptSubmitted } from "./ai/queue.js";

// Server-side exam lifecycle: the deadline is derived from when the attempt
// started, never from the browser, and an attempt is finalized exactly once.

/** Answers sent after the deadline are still accepted for this long (slow or briefly offline connections). */
export const SUBMIT_GRACE_MS = 2 * 60_000;

export type SubmitReason = "MANUAL" | "TIME_EXPIRED" | "VIOLATIONS";

export const deadlineOf = (attempt: { startedAt: Date | null }, durationMinutes: number) =>
  attempt.startedAt ? attempt.startedAt.getTime() + durationMinutes * 60_000 : null;

export type AnswerInput = { questionId: string; selectedOption?: number | null; textAnswer?: string | null };

/**
 * Checks answers against the exam's questions: known question, no
 * duplicates, an option that exists for MCQs, text only for descriptive ones.
 */
export function cleanAnswers(questions: Question[], answers: AnswerInput[]) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  return answers.map((answer) => {
    const question = byId.get(answer.questionId);
    if (!question) throw new HttpError(400, "Unknown question in answers");
    if (seen.has(question.id)) throw new HttpError(400, "A question was answered twice");
    seen.add(question.id);

    if (question.type === "MCQ") {
      const options = Array.isArray(question.options) ? question.options.length : 0;
      const selected = answer.selectedOption ?? null;
      if (selected !== null && (!Number.isInteger(selected) || selected < 0 || selected >= options))
        throw new HttpError(400, "Selected option does not exist");
      return { questionId: question.id, selectedOption: selected, textAnswer: null };
    }
    return { questionId: question.id, selectedOption: null, textAnswer: answer.textAnswer ?? null };
  });
}

/**
 * Saves the final answers (when given), marks the attempt submitted and
 * scores the multiple-choice answers. Returns false if it was already
 * submitted, so concurrent or repeated submissions are ignored.
 */
export async function finalizeAttempt(attemptId: string, reason: SubmitReason, answers?: AnswerInput[]) {
  const attempt = await db.examAttempt.findUnique({
    where: { id: attemptId },
    include: { exam: { include: { questions: true } } },
  });
  if (!attempt) return false;
  const cleaned = answers ? cleanAnswers(attempt.exam.questions, answers) : null;

  const finalized = await db.$transaction(async (tx) => {
    // Only one caller can move the attempt out of STARTED.
    const lock = await tx.examAttempt.updateMany({
      where: { id: attemptId, status: "STARTED" },
      data: {
        status: "SUBMITTED",
        submittedAt: new Date(),
        submitReason: reason,
        autoSubmitted: reason !== "MANUAL",
        activeSessionId: null,
      },
    });
    if (!lock.count) return false;

    for (const answer of cleaned ?? []) {
      await tx.answer.upsert({
        where: { attemptId_questionId: { attemptId, questionId: answer.questionId } },
        create: { attemptId, ...answer },
        update: { selectedOption: answer.selectedOption, textAnswer: answer.textAnswer },
      });
    }

    // Score multiple choice; descriptive answers wait for a reviewer.
    const questions = new Map(attempt.exam.questions.map((q) => [q.id, q]));
    const saved = await tx.answer.findMany({ where: { attemptId } });
    let score = 0;
    for (const answer of saved) {
      const question = questions.get(answer.questionId);
      if (question?.type !== "MCQ") continue;
      const awarded = answer.selectedOption !== null && answer.selectedOption === question.correctOption ? question.marks : 0;
      score += awarded;
      await tx.answer.update({ where: { id: answer.id }, data: { awardedMarks: awarded } });
    }
    await tx.examAttempt.update({ where: { id: attemptId }, data: { score } });

    if (attempt.applicationId)
      await tx.application.updateMany({
        where: { id: attempt.applicationId, status: { in: ["APPLIED", "SHORTLISTED", "EXAM_INVITED"] } },
        data: { status: "EXAM_COMPLETED" },
      });
    if (attempt.talentPoolMemberId)
      await tx.talentPoolMember.updateMany({
        where: { id: attempt.talentPoolMemberId, status: { in: ["APPLIED", "SHORTLISTED", "EXAM_INVITED"] } },
        data: { status: "EXAM_COMPLETED" },
      });
    return true;
  });

  if (finalized) {
    const candidate = await db.user.findUnique({ where: { id: attempt.userId }, select: { name: true } });
    const how = reason === "MANUAL" ? "submitted" : reason === "TIME_EXPIRED" ? "ran out of time on" : "was auto-submitted (violations) for";
    await notifyStaff(["ADMIN", "HR", "REVIEWER"], {
      type: "EXAM_SUBMITTED",
      section: "grading",
      title: "Exam submitted",
      body: `${candidate?.name ?? "A candidate"} ${how} “${attempt.exam.title}”.`,
      link: "/admin/grading",
    });
    // Descriptive answers: 0 marks for unanswered ones, AI evaluation queued
    // for the rest. Runs in the background and never affects the submission.
    void onAttemptSubmitted(attemptId).catch((e) => console.error("[ai] couldn't queue evaluation", e));
  }
  return finalized;
}

/** Finalizes attempts whose time (plus grace) has run out, using saved answers. */
export async function sweepExpiredAttempts() {
  const started = await db.examAttempt.findMany({
    where: { status: "STARTED", startedAt: { not: null } },
    select: { id: true, startedAt: true, exam: { select: { durationMinutes: true } } },
  });
  const now = Date.now();
  for (const attempt of started) {
    const deadline = deadlineOf(attempt, attempt.exam.durationMinutes)!;
    if (now > deadline + SUBMIT_GRACE_MS) await finalizeAttempt(attempt.id, "TIME_EXPIRED");
  }
}

export function startExamSweeper() {
  const run = () => void sweepExpiredAttempts().catch((e) => console.error("[exam] sweep failed", e));
  run();
  setInterval(run, 60_000).unref();
}

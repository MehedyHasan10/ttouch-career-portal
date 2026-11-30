import crypto from "node:crypto";
import { Prisma, type Exam } from "@prisma/client";
import { db, origin } from "./shared.js";
import { HttpError } from "./errors.js";
import { applicationVars, formatDateTime, getTemplate, sendTemplate } from "./email/notify.js";
import { getEmailSettings } from "./email/settings.js";
import { notifyUsers } from "./notifications.js";

// Exam invitations: one per exam and application. Each send creates (or
// re-keys) the candidate's exam attempt, so the emailed link is the only copy
// of the access token; resending a failed invitation issues a new link.

export const LINK_VALID_DAYS = 7;

const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** The link stays valid for 7 days from now, or from the exam date if later. */
export function linkExpiry(exam: Pick<Exam, "examDate">) {
  const start = Math.max(Date.now(), exam.examDate?.getTime() ?? 0);
  return new Date(start + LINK_VALID_DAYS * 86400000);
}

/** Why invitation emails can't be sent at the moment, or null. */
export async function invitationBlocker() {
  const [settings, template] = await Promise.all([getEmailSettings(), getTemplate("EXAM_INVITATION")]);
  if (settings && !settings.notificationsEnabled)
    return "Email notifications are turned off. Turn them on in Settings → Email Settings to send invitations.";
  if (!template.enabled)
    return "The online exam invitation template is turned off in Settings → Email Settings.";
  return null;
}

type Skipped = { applicationId: string; reason: string };

/**
 * Invites the given applications to an exam. Already-invited applications are
 * skipped (failed ones are retried), suspended candidates are skipped, and a
 * draft exam is published. Emails are queued; their delivery updates each
 * invitation's status.
 */
export async function inviteApplications(examId: string, applicationIds: string[], actorId: string) {
  const blocker = await invitationBlocker();
  if (blocker) throw new HttpError(400, blocker);

  const exam = await db.exam.findUnique({
    where: { id: examId },
    include: { questions: { select: { marks: true } } },
  });
  if (!exam) throw new HttpError(404, "Exam not found");

  if (!exam.published) await db.exam.update({ where: { id: exam.id }, data: { published: true } });

  const ids = [...new Set(applicationIds)];
  const [applications, existing] = await Promise.all([
    db.application.findMany({
      where: { id: { in: ids } },
      select: { id: true, userId: true, status: true, user: { select: { bannedAt: true } } },
    }),
    db.examInvitation.findMany({
      where: { examId, applicationId: { in: ids } },
      include: { attempt: { select: { status: true } } },
    }),
  ]);
  const applicationById = new Map(applications.map((a) => [a.id, a]));
  const invitationByApplication = new Map(existing.map((i) => [i.applicationId, i]));

  const totalMarks = exam.questions.reduce((sum, q) => sum + q.marks, 0);
  const examVars = {
    exam_title: exam.title,
    exam_date: exam.examDate ? formatDateTime(exam.examDate) : "Any time before the link expires",
    exam_duration: `${exam.durationMinutes} minutes`,
    exam_instructions: exam.instructions?.trim() || "No special instructions.",
    exam_total_marks: String(totalMarks),
    exam_pass_mark: String(exam.passMark),
  };

  const batchId = crypto.randomUUID();
  const skipped: Skipped[] = [];
  let queued = 0;

  for (const applicationId of ids) {
    const application = applicationById.get(applicationId);
    const previous = invitationByApplication.get(applicationId);

    if (!application) {
      skipped.push({ applicationId, reason: "Application not found" });
      continue;
    }
    if (application.user.bannedAt) {
      skipped.push({ applicationId, reason: "Candidate account is suspended" });
      continue;
    }
    if (previous && previous.status !== "FAILED") {
      skipped.push({ applicationId, reason: "Already invited" });
      continue;
    }
    if (previous?.attempt && previous.attempt.status !== "INVITED") {
      skipped.push({ applicationId, reason: "Candidate has already started this exam" });
      continue;
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = linkExpiry(exam);
    const jobId = crypto.randomUUID();
    let invitationId: string;

    try {
      invitationId = await db.$transaction(async (tx) => {
        let attemptId = previous?.attemptId ?? null;
        if (attemptId) {
          await tx.examAttempt.update({
            where: { id: attemptId },
            data: { tokenHash: hashToken(token), expiresAt },
          });
        } else {
          const attempt = await tx.examAttempt.create({
            data: {
              examId: exam.id,
              userId: application.userId,
              applicationId,
              tokenHash: hashToken(token),
              expiresAt,
            },
          });
          attemptId = attempt.id;
        }

        const invitation = previous
          ? await tx.examInvitation.update({
              where: { id: previous.id },
              data: {
                attemptId,
                status: "PENDING",
                batchId,
                lastJobId: jobId,
                sendCount: { increment: 1 },
                lastError: null,
                invitedById: actorId,
              },
            })
          : await tx.examInvitation.create({
              data: {
                examId: exam.id,
                applicationId,
                userId: application.userId,
                attemptId,
                batchId,
                lastJobId: jobId,
                invitedById: actorId,
              },
            });

        if (application.status === "APPLIED" || application.status === "SHORTLISTED")
          await tx.application.update({ where: { id: applicationId }, data: { status: "EXAM_INVITED" } });

        return invitation.id;
      });
    } catch (error) {
      // Another admin invited the same application at the same moment.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        skipped.push({ applicationId, reason: "Already invited" });
        continue;
      }
      throw error;
    }

    try {
      const found = await applicationVars(applicationId);
      if (!found) throw new Error("Application not found");
      await sendTemplate("EXAM_INVITATION", {
        to: found.application.user.email,
        userId: found.application.user.id,
        vars: {
          ...found.vars,
          ...examVars,
          exam_link: `${origin}/exam/${token}`,
          exam_link_expires: formatDateTime(expiresAt),
        },
        examInvitationId: invitationId,
        jobId,
      });
      await notifyUsers([application.userId], {
        type: "EXAM_INVITATION",
        title: "Online exam invitation",
        body: `You are invited to take “${exam.title}”. Your personal exam link was sent to your email.`,
        link: "/dashboard",
      });
      queued++;
    } catch (error) {
      await db.examInvitation.update({
        where: { id: invitationId },
        data: { status: "FAILED", lastError: error instanceof Error ? error.message : String(error) },
      });
      skipped.push({ applicationId, reason: "Could not queue the email" });
    }
  }

  return { batchId, queued, skipped, published: !exam.published };
}

/** Re-sends failed invitations of an exam (optionally only some, or one batch). */
export async function resendFailed(
  examId: string,
  filter: { invitationIds?: string[]; batchId?: string },
  actorId: string,
) {
  const failed = await db.examInvitation.findMany({
    where: {
      examId,
      status: "FAILED",
      ...(filter.invitationIds ? { id: { in: filter.invitationIds } } : {}),
      ...(filter.batchId ? { batchId: filter.batchId } : {}),
    },
    select: { applicationId: true },
  });
  if (!failed.length) throw new HttpError(400, "There are no failed invitations to resend");
  return inviteApplications(examId, failed.map((f) => f.applicationId), actorId);
}

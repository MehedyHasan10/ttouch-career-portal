import crypto from "node:crypto";
import { Prisma, type ApplicationStatus, type Exam } from "@prisma/client";
import { db, origin } from "./shared.js";
import { HttpError } from "./errors.js";
import { applicationVars, formatDateTime, getTemplate, sendTemplate, talentPoolVars } from "./email/notify.js";
import { getEmailSettings } from "./email/settings.js";
import { notifyUsers } from "./notifications.js";

// Exam invitations: one per exam and application, or per exam and talent pool
// entry (a candidate is never invited to the same exam twice). Each send
// creates (or re-keys) the candidate's exam attempt, so the emailed link is the
// only copy of the access token; resending a failed invitation issues a new link.

export const LINK_VALID_DAYS = 7;

const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/**
 * The link is valid until the exam's entry closes; without a closing time, for
 * 7 days from now or from the start time if that is later.
 */
export function linkExpiry(exam: Pick<Exam, "examDate" | "entryClosesAt">) {
  if (exam.entryClosesAt) return exam.entryClosesAt;
  const start = Math.max(Date.now(), exam.examDate?.getTime() ?? 0);
  return new Date(start + LINK_VALID_DAYS * 86400000);
}

/** The schedule in words, for emails and notifications. */
export function scheduleText(exam: Pick<Exam, "examDate" | "entryClosesAt">) {
  const until = exam.entryClosesAt ? formatDateTime(exam.entryClosesAt) : null;
  if (exam.examDate) return `${formatDateTime(exam.examDate)}${until ? ` (you can start until ${until})` : ""}`;
  return until ? `Any time until ${until}` : "Any time before the link expires";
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

export type InviteTargets = { applicationIds?: string[]; talentPoolMemberIds?: string[] };
type Skipped = { applicationId?: string; talentPoolMemberId?: string; reason: string };

/** One candidate to invite: from a job application or from the talent pool. */
type Target = {
  kind: "application" | "talentPool";
  id: string;
  userId: string;
  status: ApplicationStatus;
  banned: boolean;
};

const keyOf = (t: Pick<Target, "kind" | "id">) =>
  t.kind === "application" ? { applicationId: t.id } : { talentPoolMemberId: t.id };

/**
 * Invites applications and/or talent pool candidates to an exam. Already
 * invited candidates are skipped (failed invitations are retried), as are
 * suspended accounts and anyone already invited to this exam the other way.
 * A draft exam is published. Emails are queued; their delivery updates each
 * invitation's status.
 */
export async function inviteCandidates(examId: string, targets: InviteTargets, actorId: string) {
  const blocker = await invitationBlocker();
  if (blocker) throw new HttpError(400, blocker);

  const exam = await db.exam.findUnique({
    where: { id: examId },
    include: { questions: { select: { marks: true } } },
  });
  if (!exam) throw new HttpError(404, "Exam not found");

  if (!exam.published) await db.exam.update({ where: { id: exam.id }, data: { published: true } });

  const applicationIds = [...new Set(targets.applicationIds ?? [])];
  const memberIds = [...new Set(targets.talentPoolMemberIds ?? [])];
  const select = { id: true, userId: true, status: true, user: { select: { bannedAt: true } } } as const;
  const [applications, members] = await Promise.all([
    applicationIds.length ? db.application.findMany({ where: { id: { in: applicationIds } }, select }) : [],
    memberIds.length ? db.talentPoolMember.findMany({ where: { id: { in: memberIds } }, select }) : [],
  ]);
  const toTarget = (kind: Target["kind"]) => (row: (typeof applications)[number]): [string, Target] => [
    `${kind}:${row.id}`,
    { kind, id: row.id, userId: row.userId, status: row.status, banned: Boolean(row.user.bannedAt) },
  ];
  const found = new Map<string, Target>([...applications.map(toTarget("application")), ...members.map(toTarget("talentPool"))]);

  // Every invitation to this exam of the candidates involved, from either source.
  const existing = await db.examInvitation.findMany({
    where: { examId, userId: { in: [...new Set([...found.values()].map((t) => t.userId))] } },
    include: { attempt: { select: { status: true } } },
  });

  const totalMarks = exam.questions.reduce((sum, q) => sum + q.marks, 0);
  const examVars = {
    exam_title: exam.title,
    exam_date: scheduleText(exam),
    exam_duration: `${exam.durationMinutes} minutes`,
    exam_instructions: exam.instructions?.trim() || "No special instructions.",
    exam_total_marks: String(totalMarks),
    exam_pass_mark: String(exam.passMark),
  };

  const batchId = crypto.randomUUID();
  const skipped: Skipped[] = [];
  const invitedUsers = new Set<string>();
  let queued = 0;

  const requested: Pick<Target, "kind" | "id">[] = [
    ...applicationIds.map((id) => ({ kind: "application" as const, id })),
    ...memberIds.map((id) => ({ kind: "talentPool" as const, id })),
  ];

  for (const request of requested) {
    const key = keyOf(request);
    const target = found.get(`${request.kind}:${request.id}`);
    if (!target) {
      skipped.push({ ...key, reason: request.kind === "application" ? "Application not found" : "Talent pool candidate not found" });
      continue;
    }
    const previous = existing.find((i) =>
      target.kind === "application" ? i.applicationId === target.id : i.talentPoolMemberId === target.id,
    );
    // Already invited to this exam the other way, or earlier in this send.
    const elsewhere = existing.some((i) => i.userId === target.userId && i !== previous && i.status !== "FAILED");

    if (target.banned) {
      skipped.push({ ...key, reason: "Candidate account is suspended" });
      continue;
    }
    if (invitedUsers.has(target.userId) || elsewhere) {
      skipped.push({ ...key, reason: "Already invited to this exam (application or talent pool)" });
      continue;
    }
    if (previous && previous.status !== "FAILED") {
      skipped.push({ ...key, reason: "Already invited" });
      continue;
    }
    if (previous?.attempt && previous.attempt.status !== "INVITED") {
      skipped.push({ ...key, reason: "Candidate has already started this exam" });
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
              userId: target.userId,
              ...key,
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
                ...key,
                userId: target.userId,
                attemptId,
                batchId,
                lastJobId: jobId,
                invitedById: actorId,
              },
            });

        // Early-stage candidates move to "Exam invited".
        if (target.status === "APPLIED" || target.status === "SHORTLISTED") {
          if (target.kind === "application")
            await tx.application.update({ where: { id: target.id }, data: { status: "EXAM_INVITED" } });
          else await tx.talentPoolMember.update({ where: { id: target.id }, data: { status: "EXAM_INVITED" } });
        }

        return invitation.id;
      });
    } catch (error) {
      // Another admin invited the same candidate at the same moment.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        skipped.push({ ...key, reason: "Already invited" });
        continue;
      }
      throw error;
    }
    invitedUsers.add(target.userId);

    try {
      const details = target.kind === "application" ? await applicationVars(target.id) : await talentPoolVars(target.id);
      if (!details) throw new Error("Candidate not found");
      const user = "application" in details ? details.application.user : details.member.user;
      await sendTemplate("EXAM_INVITATION", {
        to: user.email,
        userId: user.id,
        vars: {
          ...details.vars,
          ...examVars,
          exam_link: `${origin}/exam/${token}`,
          exam_link_expires: formatDateTime(expiresAt),
        },
        examInvitationId: invitationId,
        jobId,
      });
      await notifyUsers([target.userId], {
        type: "EXAM_INVITATION",
        title: "Online exam invitation",
        body: `You are invited to take “${exam.title}”. Your personal exam link is on its way to your email; once it arrives you can also start the exam from My Exams.`,
        link: "/dashboard/exams",
      });
      queued++;
    } catch (error) {
      await db.examInvitation.update({
        where: { id: invitationId },
        data: { status: "FAILED", lastError: error instanceof Error ? error.message : String(error) },
      });
      skipped.push({ ...key, reason: "Could not queue the email" });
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
    select: { applicationId: true, talentPoolMemberId: true },
  });
  if (!failed.length) throw new HttpError(400, "There are no failed invitations to resend");
  return inviteCandidates(
    examId,
    {
      applicationIds: failed.flatMap((f) => (f.applicationId ? [f.applicationId] : [])),
      talentPoolMemberIds: failed.flatMap((f) => (f.talentPoolMemberId ? [f.talentPoolMemberId] : [])),
    },
    actorId,
  );
}

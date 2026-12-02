import { Router } from "express";
import {
  db,
  SECRET,
  origin,
  uploadDir,
  upload,
  auth,
  roles,
  staff,
  wrap,
  publicUser,
  extractCV,
  evaluateAnswer,
  z,
  crypto,
  path,
  fs,
  bcrypt,
  jwt,
} from "../core/shared.js";
import type { Request } from "express";
import { Prisma, type ApplicationStatus, type InvitationStatus } from "@prisma/client";
import {
  dateRange,
  isPaged,
  paged,
  pageParams,
  queryEnum,
  queryText,
  sortParams,
  querySearch,
} from "../core/pagination.js";
import { HttpError } from "../core/errors.js";
import { audit } from "../core/audit.js";
import { linkUserPhotos } from "../core/photos.js";
import { inviteCandidates, linkExpiry, resendFailed, scheduleText } from "../core/examInvitations.js";
import { prepareDescriptiveAnswers, queueAttemptEvaluation, recomputeScore } from "../core/ai/queue.js";
import { formatDateTime, notifyApplication, notifyTalentPool } from "../core/email/notify.js";
import { notifyUsers } from "../core/notifications.js";
import { describeDevice } from "../core/device.js";
import {
  cleanAnswers,
  deadlineOf,
  finalizeAttempt,
  SUBMIT_GRACE_MS,
} from "../core/examRuntime.js";
import {
  countsAsViolation,
  deviceAllowed,
  policyFor,
  VIOLATION_TYPES,
  type ExamPolicy,
  type ViolationType,
} from "../core/examSecurity.js";

const router = Router();

const APPLICATION_STATUSES = [
  "APPLIED",
  "SHORTLISTED",
  "EXAM_INVITED",
  "EXAM_COMPLETED",
  "EXAM_PASSED",
  "EXAM_FAILED",
  "INTERVIEW",
  "REJECTED",
  "HIRED",
] as const;

// Statuses that mean the application passed shortlisting.
const SHORTLISTED_STATUSES: ApplicationStatus[] = [
  "SHORTLISTED",
  "EXAM_INVITED",
  "EXAM_COMPLETED",
  "EXAM_PASSED",
  "EXAM_FAILED",
  "INTERVIEW",
  "HIRED",
];

const INVITATION_STATUSES = ["PENDING", "SENT", "FAILED"] as const;

const examInput = z.object({
  title: z.string().trim().min(3).max(200),

  durationMinutes: z.number().int().min(1).max(240),

  passMark: z.number().int().min(0).default(0),

  published: z.boolean().default(false),

  // Start time and the last moment to start (both optional).
  examDate: z.coerce.date().nullable().optional(),

  entryClosesAt: z.coerce.date().nullable().optional(),

  instructions: z.string().trim().max(5000).optional(),

  questions: z
    .array(
      z.object({
        prompt: z.string().min(3),

        type: z.enum(["MCQ", "DESCRIPTIVE"]),

        options: z.array(z.string()).optional(),

        correctOption: z.number().int().optional(),

        rubric: z.string().optional(),

        // Model answer for descriptive questions (used by AI evaluation).
        referenceAnswer: z.string().max(20000).optional(),

        marks: z.number().int().positive(),
      }),
    )
    .min(1),
});

router.post(
  "/api/admin/exams",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const d = examInput
      .refine(
        (v) => v.passMark <= v.questions.reduce((sum, q) => sum + q.marks, 0),
        { message: "Pass mark can't be more than the total marks", path: ["passMark"] },
      )
      .refine((v) => !v.examDate || !v.entryClosesAt || v.entryClosesAt > v.examDate, {
        message: "Entry must close after the exam start time",
        path: ["entryClosesAt"],
      })
      .refine((v) => !v.entryClosesAt || v.entryClosesAt.getTime() > Date.now(), {
        message: "Entry close time must be in the future",
        path: ["entryClosesAt"],
      })
      .parse(req.body);

    const exam = await db.exam.create({
      data: {
        title: d.title,

        durationMinutes: d.durationMinutes,

        passMark: d.passMark,

        published: d.published,

        examDate: d.examDate ?? null,

        entryClosesAt: d.entryClosesAt ?? null,

        instructions: d.instructions || null,

        questions: {
          create: d.questions.map((q, i) => ({
            ...q,

            order: i,
          })),
        },
      },
    });

    await audit(req, "exam.created", {
      entity: "Exam",
      entityId: exam.id,
      details: { title: exam.title, questions: d.questions.length },
    });

    res.status(201).json(exam);
  }),
);

router.get(
  "/api/admin/exams",

  auth,

  roles(...staff, "REVIEWER"),

  wrap(async (req, res) => {
    if (!isPaged(req))
      return res.json(
        await db.exam.findMany({
          include: {
            questions: true,
          },

          orderBy: {
            createdAt: "desc",
          },
        }),
      );

    const params = pageParams(req);
    const search = querySearch(req);
    const status = queryEnum(req, "status", ["PUBLISHED", "DRAFT"] as const);
    const sort = sortParams(req, ["createdAt", "title", "examDate"] as const, "createdAt");

    const where: Prisma.ExamWhereInput = {
      ...(search ? { title: { contains: search, mode: "insensitive" } } : {}),
      ...(status ? { published: status === "PUBLISHED" } : {}),
    };

    const [exams, total, all, published] = await Promise.all([
      db.exam.findMany({
        where,
        include: { _count: { select: { questions: true } }, questions: { select: { marks: true } } },
        orderBy: [{ [sort.key]: sort.order }, { id: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      db.exam.count({ where }),
      db.exam.count(),
      db.exam.count({ where: { published: true } }),
    ]);

    // Invitation counts per status for the exams on this page.
    const counts = await db.examInvitation.groupBy({
      by: ["examId", "status"],
      where: { examId: { in: exams.map((e) => e.id) } },
      _count: { _all: true },
    });

    res.json(
      paged(
        exams.map(({ questions, ...exam }) => ({
          ...exam,
          totalMarks: questions.reduce((sum, q) => sum + q.marks, 0),
          invitations: Object.fromEntries(
            INVITATION_STATUSES.map((s) => [
              s,
              counts.find((c) => c.examId === exam.id && c.status === s)?._count._all ?? 0,
            ]),
          ),
        })),
        total,
        params,
        { stats: { total: all, published } },
      ),
    );
  }),
);

/** A candidate's active invitations to this exam (either source), for the selection lists. */
const invitedToExam = (examId: string | undefined) =>
  examId
    ? { where: { examId, status: { not: "FAILED" as const } }, select: { id: true, applicationId: true, talentPoolMemberId: true, status: true } }
    : false;

/** An invitation to the same exam other than the row's own (e.g. through the talent pool). */
function invitedElsewhere(
  invitations: { id: string; applicationId: string | null; talentPoolMemberId: string | null; status: string }[] | undefined,
  ownId: string | undefined,
) {
  const other = invitations?.find((i) => i.id !== ownId);
  return other ? { source: other.talentPoolMemberId ? "TALENT_POOL" : "APPLICATION", status: other.status } : null;
}

/** Filters of the candidate selection list (see /api/admin/exams/candidates). */
function candidateWhere(req: Request): Prisma.ApplicationWhereInput {
  const examId = queryText(req, "examId");
  const search = querySearch(req);
  const departmentId = queryText(req, "departmentId");
  const jobId = queryText(req, "jobId");
  const status = queryEnum(req, "status", APPLICATION_STATUSES);
  const shortlisted = queryEnum(req, "shortlisted", ["YES", "NO"] as const);
  const invitation = queryEnum(req, "invitation", ["NOT_INVITED", ...INVITATION_STATUSES] as const);
  const createdAt = dateRange(req);

  // Suspended candidates can't sign in, so they can't be invited.
  const and: Prisma.ApplicationWhereInput[] = [{ user: { bannedAt: null } }];

  if (search)
    and.push({
      user: {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
        ],
      },
    });
  if (departmentId) and.push({ job: { departmentId } });
  if (jobId) and.push({ jobId });
  if (status) and.push({ status });
  if (shortlisted)
    and.push({ status: shortlisted === "YES" ? { in: SHORTLISTED_STATUSES } : { notIn: SHORTLISTED_STATUSES } });
  if (createdAt) and.push({ createdAt });
  if (invitation) {
    if (!examId) throw new HttpError(400, "The invitation filter needs an exam");
    and.push(
      invitation === "NOT_INVITED"
        ? { examInvitations: { none: { examId } } }
        : { examInvitations: { some: { examId, status: invitation } } },
    );
  }

  return { AND: and };
}

// Applications to choose from when inviting candidates to an exam, with their
// invitation state for that exam (when examId is given).
router.get(
  "/api/admin/exams/candidates",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const params = pageParams(req);
    const examId = queryText(req, "examId");
    const where = candidateWhere(req);
    const sort = sortParams(req, ["createdAt", "name", "job", "status"] as const, "createdAt");
    const orderBy: Prisma.ApplicationOrderByWithRelationInput =
      sort.key === "name"
        ? { user: { name: sort.order } }
        : sort.key === "job"
          ? { job: { title: sort.order } }
          : { [sort.key]: sort.order };

    const [applications, total] = await Promise.all([
      db.application.findMany({
        where,
        select: {
          id: true,
          createdAt: true,
          status: true,
          user: { select: { id: true, name: true, email: true, examInvitations: invitedToExam(examId) } },
          job: { select: { id: true, title: true, department: { select: { id: true, name: true } } } },
          examInvitations: examId
            ? { where: { examId }, select: { id: true, status: true, sentAt: true, lastError: true, sendCount: true } }
            : false,
        },
        orderBy: [orderBy, { id: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      db.application.count({ where }),
    ]);

    const users = await linkUserPhotos(applications.map(({ user: { examInvitations, ...user } }) => user));

    res.json(
      paged(
        applications.map(({ examInvitations, job, ...application }, i) => ({
          ...application,
          user: users[i],
          job: { id: job.id, title: job.title },
          department: job.department,
          shortlisted: SHORTLISTED_STATUSES.includes(application.status),
          invitation: examInvitations?.[0] ?? null,
          invitedElsewhere: invitedElsewhere(application.user.examInvitations, examInvitations?.[0]?.id),
        })),
        total,
        params,
      ),
    );
  }),
);

const MAX_INVITES = 5000;

// Every application matching the filters that can still be invited, for
// "select all" across pages.
router.get(
  "/api/admin/exams/candidates/ids",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const examId = queryText(req, "examId");
    const invitable: InvitationStatus[] = ["PENDING", "SENT"];
    const where: Prisma.ApplicationWhereInput = {
      AND: [
        candidateWhere(req),
        ...(examId ? [{ user: { examInvitations: { none: { examId, status: { in: invitable } } } } }] : []),
      ],
    };

    const rows = await db.application.findMany({
      where,
      select: { id: true },
      orderBy: { createdAt: "desc" },
      take: MAX_INVITES + 1,
    });

    res.json({
      ids: rows.slice(0, MAX_INVITES).map((r) => r.id),
      truncated: rows.length > MAX_INVITES,
    });
  }),
);

/** Filters of the talent pool selection list (see /api/admin/exams/talent-pool-candidates). */
function talentPoolWhere(req: Request): Prisma.TalentPoolMemberWhereInput {
  const examId = queryText(req, "examId");
  const search = querySearch(req);
  const departmentId = queryText(req, "departmentId");
  const status = queryEnum(req, "status", APPLICATION_STATUSES);
  const invitation = queryEnum(req, "invitation", ["NOT_INVITED", ...INVITATION_STATUSES] as const);
  const joinedAt = dateRange(req);

  // Same pool as the Talent Pool page (candidates with a CV); suspended
  // accounts can't sign in, so they can't be invited.
  const and: Prisma.TalentPoolMemberWhereInput[] = [{ user: { bannedAt: null, resumes: { some: {} } } }];

  if (search)
    and.push({
      user: {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
        ],
      },
    });
  if (departmentId) and.push({ departmentId: departmentId === "UNASSIGNED" ? null : departmentId });
  if (status) and.push({ status });
  if (joinedAt) and.push({ joinedAt });
  if (invitation) {
    if (!examId) throw new HttpError(400, "The invitation filter needs an exam");
    and.push(
      invitation === "NOT_INVITED"
        ? { examInvitations: { none: { examId } } }
        : { examInvitations: { some: { examId, status: invitation } } },
    );
  }

  return { AND: and };
}

// Talent pool candidates to choose from when inviting to an exam, with their
// invitation state for that exam (when examId is given).
router.get(
  "/api/admin/exams/talent-pool-candidates",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const params = pageParams(req);
    const examId = queryText(req, "examId");
    const where = talentPoolWhere(req);
    const sort = sortParams(req, ["joinedAt", "name", "status"] as const, "joinedAt");
    const orderBy: Prisma.TalentPoolMemberOrderByWithRelationInput =
      sort.key === "name" ? { user: { name: sort.order } } : { [sort.key]: sort.order };

    const [members, total] = await Promise.all([
      db.talentPoolMember.findMany({
        where,
        select: {
          id: true,
          joinedAt: true,
          status: true,
          skills: true,
          department: { select: { id: true, name: true } },
          user: { select: { id: true, name: true, email: true, examInvitations: invitedToExam(examId) } },
          examInvitations: examId
            ? { where: { examId }, select: { id: true, status: true, sentAt: true, lastError: true, sendCount: true } }
            : false,
        },
        orderBy: [orderBy, { id: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      db.talentPoolMember.count({ where }),
    ]);

    const users = await linkUserPhotos(members.map(({ user: { examInvitations, ...user } }) => user));

    res.json(
      paged(
        members.map(({ examInvitations, ...member }, i) => ({
          ...member,
          user: users[i],
          invitation: examInvitations?.[0] ?? null,
          invitedElsewhere: invitedElsewhere(member.user.examInvitations, examInvitations?.[0]?.id),
        })),
        total,
        params,
      ),
    );
  }),
);

// Every talent pool candidate matching the filters that can still be invited.
router.get(
  "/api/admin/exams/talent-pool-candidates/ids",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const examId = queryText(req, "examId");
    const invitable: InvitationStatus[] = ["PENDING", "SENT"];
    const where: Prisma.TalentPoolMemberWhereInput = {
      AND: [
        talentPoolWhere(req),
        ...(examId ? [{ user: { examInvitations: { none: { examId, status: { in: invitable } } } } }] : []),
      ],
    };

    const rows = await db.talentPoolMember.findMany({
      where,
      select: { id: true },
      orderBy: { joinedAt: "desc" },
      take: MAX_INVITES + 1,
    });

    res.json({
      ids: rows.slice(0, MAX_INVITES).map((r) => r.id),
      truncated: rows.length > MAX_INVITES,
    });
  }),
);

// Changes when an exam opens and when entry closes. Links of candidates who
// haven't started are re-timed and they're told the new schedule in-app.
router.patch(
  "/api/admin/exams/:id/schedule",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const d = z
      .object({
        examDate: z.coerce.date().nullable(),
        entryClosesAt: z.coerce.date().nullable(),
      })
      .refine((v) => !v.examDate || !v.entryClosesAt || v.entryClosesAt > v.examDate, {
        message: "Entry must close after the exam start time",
        path: ["entryClosesAt"],
      })
      .refine((v) => !v.entryClosesAt || v.entryClosesAt.getTime() > Date.now(), {
        message: "Entry close time must be in the future",
        path: ["entryClosesAt"],
      })
      .parse(req.body);

    const before = await db.exam.findUnique({ where: { id: String(req.params.id) }, select: { id: true } });
    if (!before) throw new HttpError(404, "Exam not found");

    const exam = await db.exam.update({
      where: { id: before.id },
      data: { examDate: d.examDate, entryClosesAt: d.entryClosesAt },
    });

    const waiting = await db.examAttempt.findMany({ where: { examId: exam.id, status: "INVITED" }, select: { id: true, userId: true } });
    if (waiting.length) {
      await db.examAttempt.updateMany({ where: { id: { in: waiting.map((a) => a.id) } }, data: { expiresAt: linkExpiry(exam) } });
      await notifyUsers([...new Set(waiting.map((a) => a.userId))], {
        type: "EXAM_INVITATION",
        title: "Exam schedule updated",
        body: `“${exam.title}”: ${scheduleText(exam)}.`,
        link: "/dashboard/exams",
      });
    }

    await audit(req, "exam.schedule_updated", {
      entity: "Exam",
      entityId: exam.id,
      details: { examDate: exam.examDate?.toISOString() ?? null, entryClosesAt: exam.entryClosesAt?.toISOString() ?? null, candidates: waiting.length },
    });

    res.json({ examDate: exam.examDate, entryClosesAt: exam.entryClosesAt, updatedCandidates: waiting.length });
  }),
);

// One exam with its questions, for the admin preview. Registered after
// /api/admin/exams/candidates so that path isn't read as an exam id.
router.get(
  "/api/admin/exams/:id",

  auth,

  roles(...staff, "REVIEWER"),

  wrap(async (req, res) => {
    const exam = await db.exam.findUnique({
      where: { id: String(req.params.id) },
      include: { questions: { orderBy: { order: "asc" } } },
    });

    if (!exam) throw new HttpError(404, "Exam not found");

    res.json(exam);
  }),
);

router.post(
  "/api/admin/exams/:id/invitations",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const ids = z.array(z.string().min(1)).max(MAX_INVITES);
    const { applicationIds = [], talentPoolMemberIds = [] } = z
      .object({ applicationIds: ids.optional(), talentPoolMemberIds: ids.optional() })
      .refine((d) => (d.applicationIds?.length ?? 0) + (d.talentPoolMemberIds?.length ?? 0) > 0, "Select at least one candidate")
      .refine(
        (d) => (d.applicationIds?.length ?? 0) + (d.talentPoolMemberIds?.length ?? 0) <= MAX_INVITES,
        `You can invite up to ${MAX_INVITES} candidates at once`,
      )
      .parse(req.body);

    const result = await inviteCandidates(String(req.params.id), { applicationIds, talentPoolMemberIds }, req.user!.id);

    await audit(req, "exam.invitations_sent", {
      entity: "Exam",
      entityId: String(req.params.id),
      details: { batchId: result.batchId, queued: result.queued, skipped: result.skipped.length },
    });

    res.status(201).json(result);
  }),
);

router.post(
  "/api/admin/exams/:id/invitations/resend",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const d = z
      .object({
        invitationIds: z.array(z.string().min(1)).min(1).max(MAX_INVITES).optional(),

        batchId: z.string().min(1).optional(),
      })
      .parse(req.body ?? {});

    const result = await resendFailed(String(req.params.id), d, req.user!.id);

    await audit(req, "exam.invitations_resent", {
      entity: "Exam",
      entityId: String(req.params.id),
      details: { batchId: result.batchId, queued: result.queued, skipped: result.skipped.length },
    });

    res.status(201).json(result);
  }),
);

// Invitation history of an exam, with counts per delivery status (for one
// send when batchId is given).
router.get(
  "/api/admin/exams/:id/invitations",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const examId = String(req.params.id);
    const params = pageParams(req);
    const search = querySearch(req);
    const status = queryEnum(req, "status", INVITATION_STATUSES);
    const batchId = queryText(req, "batchId");

    const scope: Prisma.ExamInvitationWhereInput = { examId, ...(batchId ? { batchId } : {}) };
    const where: Prisma.ExamInvitationWhereInput = {
      ...scope,
      ...(status ? { status } : {}),
      ...(search
        ? {
            user: {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { email: { contains: search, mode: "insensitive" } },
              ],
            },
          }
        : {}),
    };

    const [items, total, grouped] = await Promise.all([
      db.examInvitation.findMany({
        where,
        select: {
          id: true,
          status: true,
          batchId: true,
          sendCount: true,
          sentAt: true,
          lastError: true,
          createdAt: true,
          updatedAt: true,
          user: { select: { id: true, name: true, email: true } },
          application: { select: { id: true, status: true, job: { select: { title: true } } } },
          talentPoolMember: { select: { id: true, status: true, department: { select: { name: true } } } },
          attempt: { select: { status: true, score: true, expiresAt: true } },
        },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      db.examInvitation.count({ where }),
      db.examInvitation.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
    ]);

    res.json(
      paged(items, total, params, {
        counts: Object.fromEntries(
          INVITATION_STATUSES.map((s) => [s, grouped.find((g) => g.status === s)?._count._all ?? 0]),
        ),
      }),
    );
  }),
);

/**
 * An attempt by its emailed link token, or by its id (used by the candidate's
 * "My Exams" page). Callers check that it belongs to the signed-in candidate.
 */
async function attemptByToken(token: string) {
  return db.examAttempt.findUnique({
    where: /^[a-f0-9]{64}$/.test(token)
      ? { tokenHash: crypto.createHash("sha256").update(token).digest("hex") }
      : { id: token },

    include: {
      // Whether the invitation email was delivered (see candidateAttempt).
      invitation: { select: { status: true } },
      exam: {
        include: {
          questions: {
            orderBy: {
              order: "asc",
            },
          },
        },
      },
    },
  });
}

type CandidateAttempt = NonNullable<Awaited<ReturnType<typeof attemptByToken>>>;

const SESSION_HEADER = "x-exam-session";
// A session that sent a heartbeat this recently is considered still open.
const LIVE_SESSION_MS = 60_000;
// Counted violations closer together than this are one incident (e.g. a tab
// switch also blurring the window and leaving full screen).
const INCIDENT_MS = 1_500;
const MAX_EVENTS_PER_ATTEMPT = 1_000;

/** The signed-in candidate's attempt for this link, or a 404. */
async function candidateAttempt(req: Request & { user?: { id: string } }) {
  const attempt = await attemptByToken(String(req.params.token));
  if (!attempt) throw new HttpError(404, "Exam link invalid or expired");
  if (attempt.userId !== req.user!.id)
    throw new HttpError(
      403,
      "This exam belongs to another account. Sign out and sign in with the email address the invitation was sent to.",
      "EXAM_WRONG_ACCOUNT",
    );
  // Only candidates whose invitation email was sent can start: opening by id
  // (My Exams) waits for delivery; the emailed link itself proves it arrived.
  const byLink = /^[a-f0-9]{64}$/.test(String(req.params.token));
  if (!byLink && attempt.status === "INVITED" && attempt.invitation?.status !== "SENT")
    throw new HttpError(
      403,
      "Your exam invitation email hasn't been sent yet. You can start the exam once it arrives.",
      "EXAM_INVITATION_NOT_SENT",
    );
  // An unopened link expires; a started exam runs until its own deadline.
  if (attempt.status === "INVITED" && attempt.expiresAt < new Date())
    throw new HttpError(
      404,
      attempt.exam.entryClosesAt && attempt.exam.entryClosesAt <= new Date()
        ? `Entry to this exam closed on ${formatDateTime(attempt.exam.entryClosesAt)}.`
        : "Exam link invalid or expired",
      "EXAM_LINK_EXPIRED",
    );
  return attempt;
}

/** Finalizes the attempt if its time is up; returns the current status. */
async function settleExpiry(attempt: CandidateAttempt) {
  if (attempt.status !== "STARTED") return attempt.status;
  const deadline = deadlineOf(attempt, attempt.exam.durationMinutes)!;
  if (Date.now() > deadline + SUBMIT_GRACE_MS) {
    await finalizeAttempt(attempt.id, "TIME_EXPIRED");
    return "SUBMITTED";
  }
  return attempt.status;
}

/** Ends the request unless it comes from the attempt's active session. */
function requireSession(attempt: CandidateAttempt, req: Request) {
  if (attempt.status !== "STARTED")
    throw new HttpError(409, "This exam has already been submitted.", "EXAM_ENDED");
  const session = req.header(SESSION_HEADER);
  if (!session || session !== attempt.activeSessionId)
    throw new HttpError(409, "This exam is open in another window or on another device. Only one session can be active.", "EXAM_SESSION_REPLACED");
}

const remainingMs = (attempt: CandidateAttempt) =>
  Math.max(0, deadlineOf(attempt, attempt.exam.durationMinutes)! - Date.now());

/**
 * Stores an exam event; counted ones raise the violation count and, past
 * the limit, submit the exam automatically.
 */
async function recordViolation(
  attempt: CandidateAttempt,
  req: Request,
  type: ViolationType,
  details: Record<string, unknown> | undefined,
  policy: ExamPolicy,
) {
  const stored = await db.examViolation.count({ where: { attemptId: attempt.id } });
  if (stored >= MAX_EVENTS_PER_ATTEMPT) return { violationCount: attempt.violationCount, autoSubmitted: false };

  let counted = countsAsViolation(type, policy);
  if (counted) {
    const last = await db.examViolation.findFirst({
      where: { attemptId: attempt.id, counted: true },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    if (last && Date.now() - last.createdAt.getTime() < INCIDENT_MS) counted = false;
  }

  const device = describeDevice(req);
  await db.examViolation.create({
    data: {
      attemptId: attempt.id,
      type,
      counted,
      details: details as Prisma.InputJsonValue | undefined,
      sessionId: req.header(SESSION_HEADER) ?? null,
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
    },
  });

  if (!counted) return { violationCount: attempt.violationCount, autoSubmitted: false };

  const { violationCount } = await db.examAttempt.update({
    where: { id: attempt.id },
    data: { violationCount: { increment: 1 } },
    select: { violationCount: true },
  });

  const autoSubmitted =
    policy.autoSubmit && violationCount > policy.maxViolations && (await finalizeAttempt(attempt.id, "VIOLATIONS"));
  return { violationCount, autoSubmitted };
}

// Exam overview before starting: rules, device check and status. No questions.
// The signed-in candidate's exams: invitations, progress and published results.
router.get(
  "/api/exams/mine",

  auth,

  wrap(async (req, res) => {
    const attempts = await db.examAttempt.findMany({
      where: { userId: req.user!.id, exam: { published: true } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        startedAt: true,
        submittedAt: true,
        createdAt: true,
        score: true,
        invitation: { select: { status: true } },
        exam: { select: { title: true, durationMinutes: true, examDate: true, entryClosesAt: true, passMark: true, questions: { select: { marks: true } } } },
        application: { select: { job: { select: { title: true } } } },
        talentPoolMember: { select: { department: { select: { name: true } } } },
      },
    });
    const now = Date.now();

    res.json(
      attempts.map((a) => {
        const totalMarks = a.exam.questions.reduce((n, q) => n + q.marks, 0);
        const deadline = a.status === "STARTED" ? deadlineOf(a, a.exam.durationMinutes) : null;
        return {
          id: a.id,
          title: a.exam.title,
          durationMinutes: a.exam.durationMinutes,
          examDate: a.exam.examDate,
          entryClosesAt: a.exam.entryClosesAt,
          totalMarks,
          // NOT_STARTED | SCHEDULED | AWAITING_EMAIL | EXPIRED | IN_PROGRESS | SUBMITTED | RESULT
          state:
            a.status === "INVITED"
              ? a.expiresAt.getTime() < now
                ? "EXPIRED"
                : a.invitation?.status !== "SENT"
                  ? "AWAITING_EMAIL"
                  : a.exam.examDate && a.exam.examDate.getTime() > now
                    ? "SCHEDULED"
                    : "NOT_STARTED"
              : a.status === "STARTED"
                ? deadline !== null && now > deadline + SUBMIT_GRACE_MS
                  ? "SUBMITTED"
                  : "IN_PROGRESS"
                : a.status === "REVIEWED"
                  ? "RESULT"
                  : "SUBMITTED",
          expiresAt: a.expiresAt,
          deadline: deadline ? new Date(deadline) : null,
          invitedAt: a.createdAt,
          submittedAt: a.submittedAt,
          source: a.application
            ? { type: "APPLICATION", label: a.application.job.title }
            : a.talentPoolMember
              ? { type: "TALENT_POOL", label: a.talentPoolMember.department?.name ?? null }
              : null,
          // Scores are shown only once the result is published.
          result:
            a.status === "REVIEWED" && a.score !== null
              ? { score: a.score, totalMarks, passMark: a.exam.passMark, passed: a.score >= a.exam.passMark }
              : null,
        };
      }),
    );
  }),
);

router.get(
  "/api/exam/:token",

  auth,

  wrap(async (req, res) => {
    const attempt = await candidateAttempt(req);
    const status = await settleExpiry(attempt);
    const policy = await policyFor(attempt.exam);
    const device = describeDevice(req);
    const candidate = await db.user.findUniqueOrThrow({ where: { id: attempt.userId }, select: { id: true, name: true, email: true } });

    res.json({
      title: attempt.exam.title,
      durationMinutes: attempt.exam.durationMinutes,
      questionCount: attempt.exam.questions.length,
      totalMarks: attempt.exam.questions.reduce((sum, q) => sum + q.marks, 0),
      instructions: attempt.exam.instructions,
      status: status === "INVITED" ? "NOT_STARTED" : status === "STARTED" ? "IN_PROGRESS" : "SUBMITTED",
      // Just expired (settled above) or as recorded.
      submitReason: status === "STARTED" || status === "INVITED" ? null : attempt.status === "STARTED" ? "TIME_EXPIRED" : attempt.submitReason,
      remainingMs: status === "STARTED" ? remainingMs(attempt) : null,
      violationCount: attempt.violationCount,
      policy,
      device: { type: device.deviceType, allowed: deviceAllowed(policy, device.deviceType) },
      candidate: { name: candidate.name, email: candidate.email, reference: candidate.id.slice(-8).toUpperCase() },
      // Schedule (the page counts down to opensAt using the server's clock).
      opensAt: attempt.exam.examDate,
      entryClosesAt: attempt.exam.entryClosesAt,
      serverTime: new Date(),
    });
  }),
);

// Starts the exam (timer begins on the first start) or resumes it, and makes
// this browser the exam's only active session.
router.post(
  "/api/exam/:token/start",

  auth,

  wrap(async (req, res) => {
    const { resumeSessionId } = z.object({ resumeSessionId: z.string().max(100).optional() }).parse(req.body ?? {});
    let attempt = await candidateAttempt(req);

    const status = await settleExpiry(attempt);
    if (status !== "STARTED" && status !== "INVITED")
      throw new HttpError(409, "This exam has already been submitted.", "EXAM_ENDED");
    if (!attempt.exam.published) throw new HttpError(403, "This exam is not available yet");
    if (attempt.status === "INVITED") {
      const now = new Date();
      if (attempt.exam.examDate && now < attempt.exam.examDate)
        throw new HttpError(403, `This exam opens on ${formatDateTime(attempt.exam.examDate)}. You can start it then.`, "EXAM_NOT_OPEN");
      if (attempt.exam.entryClosesAt && now > attempt.exam.entryClosesAt)
        throw new HttpError(403, `Entry to this exam closed on ${formatDateTime(attempt.exam.entryClosesAt)}.`, "EXAM_ENTRY_CLOSED");
    }

    const policy = await policyFor(attempt.exam);
    const device = describeDevice(req);
    if (!deviceAllowed(policy, device.deviceType))
      throw new HttpError(403, `This exam can't be taken on a ${device.deviceType.toLowerCase()} device. Please use an allowed device.`);

    if (attempt.status === "INVITED") {
      // Only one request may start the clock.
      await db.examAttempt.updateMany({
        where: { id: attempt.id, status: "INVITED" },
        data: { status: "STARTED", startedAt: new Date(), startDevice: device as unknown as Prisma.InputJsonValue },
      });
      attempt = (await attemptByToken(String(req.params.token)))!;
    }

    const resuming = Boolean(resumeSessionId) && resumeSessionId === attempt.activeSessionId;
    const otherSessionLive =
      !resuming &&
      Boolean(attempt.activeSessionId) &&
      Boolean(attempt.lastHeartbeatAt) &&
      Date.now() - attempt.lastHeartbeatAt!.getTime() < LIVE_SESSION_MS;

    const sessionId = resuming ? resumeSessionId! : crypto.randomUUID();
    await db.examAttempt.update({
      where: { id: attempt.id },
      data: { activeSessionId: sessionId, lastHeartbeatAt: new Date() },
    });

    let violationCount = attempt.violationCount;
    if (resuming) {
      await recordViolation(attempt, req, "PAGE_RELOAD", undefined, policy);
    } else if (otherSessionLive) {
      const result = await recordViolation(attempt, req, "CONCURRENT_SESSION", { device: device.deviceType, browser: device.browser }, policy);
      violationCount = result.violationCount;
      if (result.autoSubmitted)
        throw new HttpError(409, "Your exam was submitted automatically after too many violations.", "EXAM_ENDED");
    }

    const saved = await db.answer.findMany({
      where: { attemptId: attempt.id },
      select: { questionId: true, selectedOption: true, textAnswer: true },
    });

    res.json({
      sessionId,
      remainingMs: remainingMs(attempt),
      violationCount,
      // Never includes the correct option or rubric.
      questions: attempt.exam.questions.map((q) => ({
        id: q.id,
        prompt: q.prompt,
        type: q.type,
        options: q.options,
        marks: q.marks,
      })),
      answers: saved,
    });
  }),
);

// Keeps the session alive and re-syncs the timer.
router.post(
  "/api/exam/:token/heartbeat",

  auth,

  wrap(async (req, res) => {
    const attempt = await candidateAttempt(req);
    if ((await settleExpiry(attempt)) !== "STARTED")
      throw new HttpError(409, "This exam has already been submitted.", "EXAM_ENDED");
    requireSession(attempt, req);
    await db.examAttempt.update({ where: { id: attempt.id }, data: { lastHeartbeatAt: new Date() } });
    res.json({ remainingMs: remainingMs(attempt), violationCount: attempt.violationCount });
  }),
);

const answersInput = z
  .array(
    z.object({
      questionId: z.string().min(1),

      selectedOption: z.number().int().nullable().optional(),

      textAnswer: z.string().max(20000, "An answer can be at most 20000 characters").nullable().optional(),
    }),
  )
  .max(500);

router.put(
  "/api/exam/:token/autosave",

  auth,

  wrap(async (req, res) => {
    const { answers } = z.object({ answers: answersInput }).parse(req.body);
    const attempt = await candidateAttempt(req);
    if ((await settleExpiry(attempt)) !== "STARTED")
      throw new HttpError(409, "This exam has already been submitted.", "EXAM_ENDED");
    requireSession(attempt, req);

    const cleaned = cleanAnswers(attempt.exam.questions, answers);
    await db.$transaction([
      ...cleaned.map((answer) =>
        db.answer.upsert({
          where: { attemptId_questionId: { attemptId: attempt.id, questionId: answer.questionId } },
          create: { attemptId: attempt.id, ...answer },
          update: { selectedOption: answer.selectedOption, textAnswer: answer.textAnswer },
        }),
      ),
      db.examAttempt.update({ where: { id: attempt.id }, data: { lastSavedAt: new Date(), lastHeartbeatAt: new Date() } }),
    ]);

    res.json({ saved: true, savedAt: new Date(), remainingMs: remainingMs(attempt) });
  }),
);

router.post(
  "/api/exam/:token/violations",

  auth,

  wrap(async (req, res) => {
    const d = z
      .object({
        type: z.enum(VIOLATION_TYPES),

        details: z
          .record(z.union([z.string().max(200), z.number(), z.boolean(), z.array(z.string().max(50)).max(10)]))
          .optional()
          .refine((v) => !v || Object.keys(v).length <= 10, "Too many details"),
      })
      .parse(req.body);

    const attempt = await candidateAttempt(req);
    if ((await settleExpiry(attempt)) !== "STARTED")
      throw new HttpError(409, "This exam has already been submitted.", "EXAM_ENDED");
    requireSession(attempt, req);

    const policy = await policyFor(attempt.exam);
    const result = await recordViolation(attempt, req, d.type, d.details, policy);

    res.json({
      ...result,
      maxViolations: policy.maxViolations,
      autoSubmit: policy.autoSubmit,
    });
  }),
);

router.post(
  "/api/exam/:token/submit",

  auth,

  wrap(async (req, res) => {
    const { answers } = z.object({ answers: answersInput }).parse(req.body);
    const attempt = await candidateAttempt(req);

    if (attempt.status !== "STARTED")
      throw new HttpError(409, "This exam has already been submitted.", "EXAM_ENDED");
    requireSession(attempt, req);

    const late = Date.now() > deadlineOf(attempt, attempt.exam.durationMinutes)! + SUBMIT_GRACE_MS;
    // Too late for new answers: submit what was saved before the deadline.
    const submitted = await finalizeAttempt(attempt.id, late ? "TIME_EXPIRED" : "MANUAL", late ? undefined : answers);
    if (!submitted)
      throw new HttpError(409, "This exam has already been submitted.", "EXAM_ENDED");

    res.json({
      message: late
        ? "Time was up, so your answers saved before the deadline were submitted."
        : "Exam submitted successfully",
      late,
    });
  }),
);

router.get(
  "/api/admin/attempts",

  auth,

  roles("ADMIN", "HR", "REVIEWER"),

  wrap(async (req, res) => {
    const include = {
      user: {
        select: {
          name: true,

          email: true,
        },
      },

      // Question types and marks, for MCQ / written totals on the review screen.
      exam: { include: { questions: { select: { id: true, type: true, marks: true } } } },
      application: { select: { job: { select: { title: true } } } },
      talentPoolMember: { select: { department: { select: { name: true } } } },

      answers: {
        include: {
          question: true,
          reviewedBy: { select: { id: true, name: true } },
        },
        orderBy: { question: { order: "asc" } },
      },
    } satisfies Prisma.ExamAttemptInclude;

    if (!isPaged(req))
      return res.json(
        await db.examAttempt.findMany({
          where: {
            status: {
              in: ["SUBMITTED", "REVIEWED"],
            },
          },

          include,

          orderBy: {
            createdAt: "desc",
          },
        }),
      );

    const params = pageParams(req);
    const search = querySearch(req);
    const status = queryEnum(req, "status", ["SUBMITTED", "REVIEWED"] as const);
    const examId = queryText(req, "examId");
    const sort = sortParams(req, ["submittedAt", "createdAt", "score"] as const, "submittedAt");

    const where: Prisma.ExamAttemptWhereInput = {
      status: status ?? { in: ["SUBMITTED", "REVIEWED"] },
      ...(examId ? { examId } : {}),
      ...(search
        ? {
            OR: [
              { user: { name: { contains: search, mode: "insensitive" } } },
              { user: { email: { contains: search, mode: "insensitive" } } },
              { exam: { title: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    // view=summary: one row per attempt without the answers (the grading
    // table); written answers still waiting for final marks are counted.
    const summary = queryText(req, "view") === "summary";
    const orderBy: Prisma.ExamAttemptOrderByWithRelationInput[] = [{ [sort.key]: { sort: sort.order, nulls: "last" } }, { id: "asc" }];
    const [items, total, grouped] = await Promise.all([
      summary
        ? db.examAttempt.findMany({
            where,
            include: {
              user: { select: { name: true, email: true } },
              exam: { select: { id: true, title: true, passMark: true, questions: { select: { type: true, marks: true } } } },
              _count: { select: { answers: { where: { awardedMarks: null, question: { type: "DESCRIPTIVE" } } } } },
            },
            orderBy,
            skip: params.skip,
            take: params.take,
          })
        : db.examAttempt.findMany({ where, include, orderBy, skip: params.skip, take: params.take }),
      db.examAttempt.count({ where }),
      db.examAttempt.groupBy({
        by: ["status"],
        where: { status: { in: ["SUBMITTED", "REVIEWED"] } },
        _count: { _all: true },
      }),
    ]);

    // Summary rows also get their written answers' AI progress, in one query.
    let rows: unknown[] = items;
    if (summary && items.length) {
      const groups = await db.answer.groupBy({
        by: ["attemptId", "aiStatus"],
        where: { attemptId: { in: items.map((i) => i.id) }, question: { type: "DESCRIPTIVE" } },
        _count: { _all: true },
      });
      rows = items.map((item) => {
        const mine = groups.filter((g) => g.attemptId === item.id);
        const count = (...statuses: (string | null)[]) =>
          mine.filter((g) => statuses.includes(g.aiStatus)).reduce((n, g) => n + g._count._all, 0);
        return {
          ...item,
          ai: {
            written: mine.reduce((n, g) => n + g._count._all, 0),
            evaluated: count("COMPLETED"),
            inProgress: count("PENDING", "PROCESSING"),
            failed: count("FAILED"),
            noAnswer: count("SKIPPED"),
            notEvaluated: count(null),
          },
        };
      });
    }

    res.json(
      paged(rows, total, params, {
        counts: {
          SUBMITTED: grouped.find((g) => g.status === "SUBMITTED")?._count._all ?? 0,
          REVIEWED: grouped.find((g) => g.status === "REVIEWED")?._count._all ?? 0,
        },
      }),
    );
  }),
);

// One submitted attempt with every answer, for the answer sheet view.
router.get(
  "/api/admin/attempts/:id",

  auth,

  roles("ADMIN", "HR", "REVIEWER"),

  wrap(async (req, res) => {
    const attempt = await db.examAttempt.findUnique({
      where: { id: String(req.params.id) },
      include: {
        user: { select: { name: true, email: true } },
        exam: { include: { questions: { select: { id: true, type: true, marks: true } } } },
        application: { select: { job: { select: { title: true } } } },
        talentPoolMember: { select: { department: { select: { name: true } } } },
        answers: {
          include: { question: true, reviewedBy: { select: { id: true, name: true } } },
          orderBy: { question: { order: "asc" } },
        },
      },
    });
    if (!attempt || !["SUBMITTED", "REVIEWED"].includes(attempt.status)) throw new HttpError(404, "Submitted attempt not found");
    res.json(attempt);
  }),
);

router.patch(
  "/api/admin/answers/:id",

  auth,

  roles("ADMIN", "HR", "REVIEWER"),

  wrap(async (req, res) => {
    const d = z

      .object({
        awardedMarks: z.number().min(0),

        feedback: z.string().optional(),
      })

      .parse(req.body);

    const answer = await db.answer.findUniqueOrThrow({
      where: {
        id: req.params.id,
      },

      include: {
        question: true,
      },
    });

    if (d.awardedMarks > answer.question.marks)
      return res.status(400).json({
        message: "Marks exceed question maximum",
      });

    await db.answer.update({
      where: {
        id: answer.id,
      },

      // A reviewer's marks: the final (approved) marks for this answer.
      data: { ...d, marksSource: "MANUAL", reviewedAt: new Date(), reviewedById: req.user!.id },
    });

    const score = await recomputeScore(answer.attemptId);

    await db.examAttempt.update({
      where: {
        id: answer.attemptId,
      },

      data: {
        score,

        status: "SUBMITTED",
      },
    });

    res.json({
      score,
    });
  }),
);

// Queues AI evaluation of every answered descriptive question of an attempt
// (unanswered ones get 0 without AI). Results arrive in the background.
router.post(
  "/api/admin/attempts/:id/ai-evaluate",

  auth,

  roles("ADMIN", "HR", "REVIEWER"),

  wrap(async (req, res) => {
    const attempt = await db.examAttempt.findUnique({
      where: { id: String(req.params.id) },
      select: { id: true, status: true },
    });

    if (!attempt || !["SUBMITTED", "REVIEWED"].includes(attempt.status))
      return res.status(404).json({ message: "Submitted attempt not found" });

    const summary = await queueAttemptEvaluation(attempt.id, "MANUAL", req.user!.id);
    if (summary.unavailable) return res.status(409).json({ message: summary.unavailable });

    res.status(202).json({
      ...summary,
      message: summary.queued
        ? `${summary.queued} answer${summary.queued === 1 ? "" : "s"} queued for AI evaluation`
        : summary.busy
          ? "These answers are already being evaluated"
          : "No written answers to evaluate",
    });
  }),
);

router.post(
  "/api/admin/attempts/:id/finalize",

  auth,

  roles("ADMIN", "HR", "REVIEWER"),

  wrap(async (req, res) => {
    const a = await db.examAttempt.findUnique({
      where: {
        id: req.params.id,
      },

      include: {
        answers: {
          include: {
            question: true,
          },
        },

        exam: { include: { questions: { select: { marks: true } } } },
      },
    });

    if (!a || a.status !== "SUBMITTED")
      return res.status(400).json({
        message: "Attempt is not awaiting review",
      });

    // Every descriptive question needs an answer row (unanswered ones get 0).
    await prepareDescriptiveAnswers(a.id);
    a.answers = await db.answer.findMany({ where: { attemptId: a.id }, include: { question: true } });

    if (a.answers.some((x) => x.question.type === "DESCRIPTIVE" && x.awardedMarks === null))
      return res.status(400).json({
        message: "Approve the marks of every written answer before publishing the result",
      });

    if (a.answers.some((x) => x.awardedMarks === null))
      return res.status(400).json({
        message: "Review and mark every answer before finalizing",
      });

    const score = a.answers.reduce((n, x) => n + (x.awardedMarks || 0), 0);

    const updated = await db.examAttempt.update({
      where: {
        id: a.id,
      },

      data: {
        status: "REVIEWED",

        score,

        reviewerNotes: String(req.body?.notes || "").slice(0, 5000),
      },
    });

    // The result moves the application / talent pool entry to "Exam passed" or
    // "Exam failed" (from the exam stages and earlier only; interview, hired
    // and rejected are kept). Re-publishing after a correction switches it.
    const passed = score >= a.exam.passMark;
    const stage = {
      from: ["APPLIED", "SHORTLISTED", "EXAM_INVITED", "EXAM_COMPLETED", passed ? "EXAM_FAILED" : "EXAM_PASSED"] as ApplicationStatus[],
      to: passed ? ("EXAM_PASSED" as const) : ("EXAM_FAILED" as const),
    };
    if (a.applicationId)
      await db.application.updateMany({ where: { id: a.applicationId, status: { in: stage.from } }, data: { status: stage.to } });
    if (a.talentPoolMemberId)
      await db.talentPoolMember.updateMany({ where: { id: a.talentPoolMemberId, status: { in: stage.from } }, data: { status: stage.to } });

    const totalMarks = a.exam.questions.reduce((n, q) => n + q.marks, 0);

    await notifyUsers([a.userId], {
      type: "EXAM_RESULT",
      title: "Exam result available",
      body: `Your result for “${a.exam.title}”: ${score}/${totalMarks} — ${score >= a.exam.passMark ? "Passed" : "Not passed"}.`,
      link: "/dashboard/exams",
    });

    const resultVars = {
      exam_title: a.exam.title,
      exam_score: String(score),
      exam_total_marks: String(a.exam.questions.reduce((n, q) => n + q.marks, 0)),
      exam_pass_mark: String(a.exam.passMark),
      exam_result: score >= a.exam.passMark ? "Passed" : "Not passed",
    };
    if (a.applicationId) await notifyApplication("EXAM_RESULT", a.applicationId, resultVars);
    else if (a.talentPoolMemberId) await notifyTalentPool("EXAM_RESULT", a.talentPoolMemberId, resultVars);

    res.json(updated);
  }),
);

export default router;

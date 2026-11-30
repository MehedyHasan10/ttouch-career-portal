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
import { inviteApplications, resendFailed } from "../core/examInvitations.js";
import { notifyApplication } from "../core/email/notify.js";

const router = Router();

const APPLICATION_STATUSES = [
  "APPLIED",
  "SHORTLISTED",
  "EXAM_INVITED",
  "EXAM_COMPLETED",
  "INTERVIEW",
  "REJECTED",
  "HIRED",
] as const;

// Statuses that mean the application passed shortlisting.
const SHORTLISTED_STATUSES: ApplicationStatus[] = [
  "SHORTLISTED",
  "EXAM_INVITED",
  "EXAM_COMPLETED",
  "INTERVIEW",
  "HIRED",
];

const INVITATION_STATUSES = ["PENDING", "SENT", "FAILED"] as const;

const examInput = z.object({
  title: z.string().trim().min(3).max(200),

  durationMinutes: z.number().int().min(1).max(240),

  passMark: z.number().int().min(0).default(0),

  published: z.boolean().default(false),

  examDate: z.coerce.date().nullable().optional(),

  instructions: z.string().trim().max(5000).optional(),

  questions: z
    .array(
      z.object({
        prompt: z.string().min(3),

        type: z.enum(["MCQ", "DESCRIPTIVE"]),

        options: z.array(z.string()).optional(),

        correctOption: z.number().int().optional(),

        rubric: z.string().optional(),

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
      .parse(req.body);

    const exam = await db.exam.create({
      data: {
        title: d.title,

        durationMinutes: d.durationMinutes,

        passMark: d.passMark,

        published: d.published,

        examDate: d.examDate ?? null,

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
          user: { select: { id: true, name: true, email: true } },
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

    const users = await linkUserPhotos(applications.map((a) => a.user));

    res.json(
      paged(
        applications.map(({ examInvitations, job, ...application }, i) => ({
          ...application,
          user: users[i],
          job: { id: job.id, title: job.title },
          department: job.department,
          shortlisted: SHORTLISTED_STATUSES.includes(application.status),
          invitation: examInvitations?.[0] ?? null,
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
        ...(examId ? [{ examInvitations: { none: { examId, status: { in: invitable } } } }] : []),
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
    const { applicationIds } = z
      .object({
        applicationIds: z
          .array(z.string().min(1))
          .min(1, "Select at least one candidate")
          .max(MAX_INVITES, `You can invite up to ${MAX_INVITES} candidates at once`),
      })
      .parse(req.body);

    const result = await inviteApplications(String(req.params.id), applicationIds, req.user!.id);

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

async function attemptByToken(token: string) {
  return db.examAttempt.findUnique({
    where: {
      tokenHash: crypto.createHash("sha256").update(token).digest("hex"),
    },

    include: {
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

router.get(
  "/api/exam/:token",

  auth,

  wrap(async (req, res) => {
    const a = await attemptByToken(req.params.token);

    if (!a || a.userId !== req.user!.id || a.expiresAt < new Date())
      return res.status(404).json({
        message: "Exam link invalid or expired",
      });

    if (a.status === "SUBMITTED" || a.status === "REVIEWED")
      return res.status(403).json({
        message: "Exam already submitted",
      });

    if (!a.startedAt)
      await db.examAttempt.update({
        where: {
          id: a.id,
        },

        data: {
          startedAt: new Date(),

          status: "STARTED",
        },
      });

    res.json({
      id: a.id,

      title: a.exam.title,

      durationMinutes: a.exam.durationMinutes,

      startedAt: a.startedAt || new Date(),

      questions: a.exam.questions.map((q) => ({
        id: q.id,

        prompt: q.prompt,

        type: q.type,

        options: q.options,

        marks: q.marks,
      })),
    });
  }),
);

router.post(
  "/api/exam/:token/submit",

  auth,

  wrap(async (req, res) => {
    const d = z

      .object({
        answers: z.array(
          z.object({
            questionId: z.string(),

            selectedOption: z.number().int().optional(),

            textAnswer: z.string().max(20000).optional(),
          }),
        ),

        activityLog: z.array(z.any()).max(1000).optional(),
      })

      .parse(req.body);

    const a = await attemptByToken(req.params.token);

    if (
      !a ||
      a.userId !== req.user!.id ||
      !a.startedAt ||
      a.status !== "STARTED"
    )
      return res.status(400).json({
        message: "Exam unavailable",
      });

    if (
      Date.now() >
      new Date(a.startedAt).getTime() + a.exam.durationMinutes * 60000 + 30000
    )
      return res.status(400).json({
        message: "Exam time expired",
      });

    const questions = new Map(a.exam.questions.map((q) => [q.id, q]));

    const unique = new Set<string>();

    let score = 0;

    const data = d.answers.map((ans) => {
      const q = questions.get(ans.questionId);

      if (!q || unique.has(ans.questionId))
        throw new Error("Invalid or duplicate question");

      unique.add(ans.questionId);

      const awarded =
        q.type === "MCQ"
          ? ans.selectedOption === q.correctOption
            ? q.marks
            : 0
          : null;

      score += awarded || 0;

      return {
        ...ans,

        questionId: q.id,

        awardedMarks: awarded,
      };
    });

    await db.$transaction(async (tx) => {
      for (const answer of data) {
        await tx.answer.upsert({
          where: {
            attemptId_questionId: {
              attemptId: a.id,

              questionId: answer.questionId,
            },
          },

          create: {
            ...answer,

            attemptId: a.id,
          },

          update: {
            selectedOption: answer.selectedOption ?? null,

            textAnswer: answer.textAnswer ?? null,

            awardedMarks: answer.awardedMarks,
          },
        });
      }

      await tx.examAttempt.update({
        where: {
          id: a.id,
        },

        data: {
          submittedAt: new Date(),

          status: "SUBMITTED",

          score,

          activityLog: d.activityLog || [],
        },
      });

      if (a.applicationId)
        await tx.application.update({
          where: {
            id: a.applicationId,
          },

          data: {
            status: "EXAM_COMPLETED",
          },
        });
    });

    res.json({
      message: "Exam submitted successfully",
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

      exam: true,

      answers: {
        include: {
          question: true,
        },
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

    const [items, total, grouped] = await Promise.all([
      db.examAttempt.findMany({
        where,
        include,
        orderBy: [{ [sort.key]: { sort: sort.order, nulls: "last" } }, { id: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      db.examAttempt.count({ where }),
      db.examAttempt.groupBy({
        by: ["status"],
        where: { status: { in: ["SUBMITTED", "REVIEWED"] } },
        _count: { _all: true },
      }),
    ]);

    res.json(
      paged(items, total, params, {
        counts: {
          SUBMITTED: grouped.find((g) => g.status === "SUBMITTED")?._count._all ?? 0,
          REVIEWED: grouped.find((g) => g.status === "REVIEWED")?._count._all ?? 0,
        },
      }),
    );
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

      data: d,
    });

    const answers = await db.answer.findMany({
      where: {
        attemptId: answer.attemptId,
      },
    });

    const score = answers.reduce((sum, x) => sum + (x.awardedMarks || 0), 0);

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

router.put(
  "/api/exam/:token/autosave",

  auth,

  wrap(async (req, res) => {
    const d = z

      .object({
        answers: z

          .array(
            z.object({
              questionId: z.string(),

              selectedOption: z.number().int().optional(),

              textAnswer: z.string().max(20000).optional(),
            }),
          )

          .max(200),

        activityLog: z.array(z.any()).max(1000).optional(),
      })

      .parse(req.body);

    const a = await attemptByToken(req.params.token);

    if (
      !a ||
      a.userId !== req.user!.id ||
      a.status !== "STARTED" ||
      !a.startedAt
    )
      return res.status(403).json({
        message: "Exam unavailable",
      });

    if (
      Date.now() >
      new Date(a.startedAt).getTime() + a.exam.durationMinutes * 60000 + 30000
    )
      return res.status(403).json({
        message: "Exam expired",
      });

    const valid = new Set(a.exam.questions.map((q) => q.id));

    for (const answer of d.answers) {
      if (!valid.has(answer.questionId))
        return res.status(400).json({
          message: "Unknown question",
        });
    }

    await db.$transaction(async (tx) => {
      for (const answer of d.answers) {
        await tx.answer.upsert({
          where: {
            attemptId_questionId: {
              attemptId: a.id,

              questionId: answer.questionId,
            },
          },

          create: {
            attemptId: a.id,

            ...answer,
          },

          update: {
            selectedOption: answer.selectedOption ?? null,

            textAnswer: answer.textAnswer ?? null,
          },
        });
      }

      await tx.examAttempt.update({
        where: {
          id: a.id,
        },

        data: {
          lastSavedAt: new Date(),

          activityLog: d.activityLog || [],
        },
      });
    });

    res.json({
      saved: true,
    });
  }),
);

router.get(
  "/api/exam/:token/saved",

  auth,

  wrap(async (req, res) => {
    const a = await attemptByToken(req.params.token);

    if (!a || a.userId !== req.user!.id || a.status !== "STARTED")
      return res.status(404).json({
        message: "Unavailable",
      });

    res.json(
      await db.answer.findMany({
        where: {
          attemptId: a.id,
        },

        select: {
          questionId: true,

          selectedOption: true,

          textAnswer: true,
        },
      }),
    );
  }),
);

router.post(
  "/api/admin/attempts/:id/ai-evaluate",

  auth,

  roles("ADMIN", "HR", "REVIEWER"),

  wrap(async (req, res) => {
    const attempt = await db.examAttempt.findUnique({
      where: {
        id: req.params.id,
      },

      include: {
        answers: {
          include: {
            question: true,
          },
        },
      },
    });

    if (!attempt || !["SUBMITTED", "REVIEWED"].includes(attempt.status))
      return res.status(404).json({
        message: "Submitted attempt not found",
      });

    const results = [];

    for (const answer of attempt.answers) {
      if (answer.question.type !== "DESCRIPTIVE") continue;

      try {
        const grade = await evaluateAnswer({
          question: answer.question.prompt,

          rubric:
            answer.question.rubric || "Assess relevance, accuracy and clarity.",

          answer: answer.textAnswer || "",

          maxMarks: answer.question.marks,
        });

        await db.answer.update({
          where: {
            id: answer.id,
          },

          data: {
            aiSuggestedMarks: grade.marks,

            feedback: `AI suggestion (${grade.confidence} confidence): ${grade.feedback}`,
          },
        });

        results.push({
          answerId: answer.id,

          ...grade,
        });
      } catch (e) {
        results.push({
          answerId: answer.id,

          error: e instanceof Error ? e.message : "Evaluation failed",
        });
      }
    }

    res.json({
      results,

      message: "AI suggestions generated; human review required",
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

    if (a.applicationId)
      await notifyApplication("EXAM_RESULT", a.applicationId, {
        exam_title: a.exam.title,

        exam_score: String(score),

        exam_total_marks: String(a.exam.questions.reduce((n, q) => n + q.marks, 0)),

        exam_pass_mark: String(a.exam.passMark),

        exam_result: score >= a.exam.passMark ? "Passed" : "Not passed",
      });

    res.json(updated);
  }),
);

export default router;

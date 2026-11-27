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
  setSession,
  publicUser,
  mail,
  extractCV,
  evaluateAnswer,
  z,
  crypto,
  path,
  fs,
  bcrypt,
  jwt,
} from "../core/shared.js";

const router = Router();

router.post(
  "/api/admin/exams",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const d = z

      .object({
        title: z.string().min(3),

        durationMinutes: z.number().int().min(1).max(240),

        passMark: z.number().int().min(0).default(0),

        published: z.boolean().default(false),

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
      })

      .parse(req.body);

    res.status(201).json(
      await db.exam.create({
        data: {
          title: d.title,

          durationMinutes: d.durationMinutes,

          passMark: d.passMark,

          published: d.published,

          questions: {
            create: d.questions.map((q, i) => ({
              ...q,

              order: i,
            })),
          },
        },
      }),
    );
  }),
);

router.get(
  "/api/admin/exams",

  auth,

  roles(...staff, "REVIEWER"),

  wrap(async (_req, res) =>
    res.json(
      await db.exam.findMany({
        include: {
          questions: true,
        },

        orderBy: {
          createdAt: "desc",
        },
      }),
    ),
  ),
);

router.post(
  "/api/admin/exams/:id/invite",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const { applicationId } = z

      .object({
        applicationId: z.string(),
      })

      .parse(req.body);

    const application = await db.application.findUnique({
      where: {
        id: applicationId,
      },

      include: {
        user: true,
      },
    });

    const exam = await db.exam.findUnique({
      where: {
        id: req.params.id,
      },
    });

    if (!application || !exam || !exam.published)
      return res.status(400).json({
        message: "Invalid application or unpublished exam",
      });

    const token = crypto.randomBytes(32).toString("hex");

    const attempt = await db.examAttempt.create({
      data: {
        examId: exam.id,

        userId: application.userId,

        applicationId,

        tokenHash: crypto.createHash("sha256").update(token).digest("hex"),

        expiresAt: new Date(Date.now() + 7 * 86400000),
      },
    });

    await db.application.update({
      where: {
        id: applicationId,
      },

      data: {
        status: "EXAM_INVITED",
      },
    });

    await mail(
      application.user.email,

      `TTouch exam invitation: ${exam.title}`,

      `Take your exam: ${origin}/exam/${token}`,
    );

    res.status(201).json({
      id: attempt.id,

      message:
        "Invitation created and email dispatched (or logged in dev mode)",
    });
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

  wrap(async (_req, res) =>
    res.json(
      await db.examAttempt.findMany({
        where: {
          status: {
            in: ["SUBMITTED", "REVIEWED"],
          },
        },

        include: {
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
        },

        orderBy: {
          createdAt: "desc",
        },
      }),
    ),
  ),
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

    res.json(
      await db.examAttempt.update({
        where: {
          id: a.id,
        },

        data: {
          status: "REVIEWED",

          score,

          reviewerNotes: String(req.body?.notes || "").slice(0, 5000),
        },
      }),
    );
  }),
);

export default router;

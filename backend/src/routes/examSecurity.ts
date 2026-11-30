import { Router } from "express";
import { Prisma } from "@prisma/client";
import { db, auth, roles, staff, wrap, z } from "../core/shared.js";
import { audit } from "../core/audit.js";
import { HttpError } from "../core/errors.js";
import { paged, pageParams, queryEnum } from "../core/pagination.js";
import { DEFAULT_POLICY, globalPolicy, policyFor, policySchema } from "../core/examSecurity.js";

const router = Router();

// Global exam security settings (administrators).
router.get(
  "/api/admin/settings/exam-security",

  auth,

  roles("ADMIN"),

  wrap(async (_req, res) => {
    const row = await db.examSecuritySettings.findUnique({ where: { id: "default" }, select: { updatedAt: true } });
    res.json({ policy: await globalPolicy(), defaults: DEFAULT_POLICY, updatedAt: row?.updatedAt ?? null });
  }),
);

router.put(
  "/api/admin/settings/exam-security",

  auth,

  roles("ADMIN"),

  wrap(async (req, res) => {
    const policy = policySchema.parse(req.body);
    const row = await db.examSecuritySettings.upsert({
      where: { id: "default" },
      create: { id: "default", ...policy, updatedById: req.user!.id },
      update: { ...policy, updatedById: req.user!.id },
    });
    await audit(req, "exam_security.updated", { entity: "ExamSecuritySettings", details: policy });
    res.json({ policy: await globalPolicy(), defaults: DEFAULT_POLICY, updatedAt: row.updatedAt });
  }),
);

// One exam's security: its own settings, or the global ones.
router.get(
  "/api/admin/exams/:id/security",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const exam = await db.exam.findUnique({ where: { id: String(req.params.id) }, select: { security: true } });
    if (!exam) throw new HttpError(404, "Exam not found");
    res.json({ useGlobal: exam.security === null, policy: await policyFor(exam), global: await globalPolicy() });
  }),
);

router.put(
  "/api/admin/exams/:id/security",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const d = z
      .object({ useGlobal: z.boolean(), policy: policySchema.optional() })
      .refine((v) => v.useGlobal || v.policy, { message: "Provide the exam's settings", path: ["policy"] })
      .parse(req.body);

    const exam = await db.exam.update({
      where: { id: String(req.params.id) },
      data: { security: d.useGlobal ? Prisma.DbNull : (d.policy as Prisma.InputJsonValue) },
      select: { id: true, security: true },
    });
    await audit(req, "exam.security_updated", {
      entity: "Exam",
      entityId: exam.id,
      details: d.useGlobal ? { useGlobal: true } : { useGlobal: false, ...d.policy },
    });
    res.json({ useGlobal: exam.security === null, policy: await policyFor(exam), global: await globalPolicy() });
  }),
);

// Activity and violation report of one exam attempt.
router.get(
  "/api/admin/attempts/:id/violations",

  auth,

  roles("ADMIN", "HR", "REVIEWER"),

  wrap(async (req, res) => {
    const attemptId = String(req.params.id);
    const params = pageParams(req);
    const counted = queryEnum(req, "counted", ["YES", "NO"] as const);

    const attempt = await db.examAttempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        status: true,
        startedAt: true,
        submittedAt: true,
        submitReason: true,
        autoSubmitted: true,
        violationCount: true,
        startDevice: true,
        user: { select: { name: true, email: true } },
        exam: { select: { title: true, durationMinutes: true, security: true } },
      },
    });
    if (!attempt) throw new HttpError(404, "Attempt not found");

    const where: Prisma.ExamViolationWhereInput = {
      attemptId,
      ...(counted ? { counted: counted === "YES" } : {}),
    };
    const [items, total, byType] = await Promise.all([
      db.examViolation.findMany({
        where,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      db.examViolation.count({ where }),
      db.examViolation.groupBy({ by: ["type"], where: { attemptId }, _count: { _all: true } }),
    ]);

    const { exam, ...summary } = attempt;
    res.json(
      paged(items, total, params, {
        attempt: { ...summary, exam: { title: exam.title, durationMinutes: exam.durationMinutes } },
        policy: await policyFor(exam),
        byType: Object.fromEntries(byType.map((t) => [t.type, t._count._all])),
      }),
    );
  }),
);

export default router;

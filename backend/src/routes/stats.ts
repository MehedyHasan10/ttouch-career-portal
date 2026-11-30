import { Router } from "express";
import { db, auth, roles, wrap } from "../core/shared.js";

const router = Router();

// Counts for the admin overview, computed in the database instead of
// downloading every application.
router.get(
  "/api/admin/stats",

  auth,

  roles("ADMIN", "HR", "REVIEWER"),

  wrap(async (_req, res) => {
    const [byStatus, openJobs, talentPool, examSubmissions] = await Promise.all([
      db.application.groupBy({ by: ["status"], _count: { _all: true } }),
      db.job.count({ where: { status: "PUBLISHED" } }),
      db.talentPoolMember.count({ where: { user: { resumes: { some: {} } } } }),
      db.examAttempt.count({ where: { status: { in: ["SUBMITTED", "REVIEWED"] } } }),
    ]);

    res.json({
      applications: {
        total: byStatus.reduce((sum, s) => sum + s._count._all, 0),
        byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count._all])),
      },
      openJobs,
      talentPool,
      examSubmissions,
    });
  }),
);

export default router;

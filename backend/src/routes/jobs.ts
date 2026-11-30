import { Router } from "express";
import {
  db,
  SESSION_COOKIE,
  resolveSession,
  auth,
  roles,
  staff,
  wrap,
  z,
} from "../core/shared.js";
import { shiftList } from "../core/shifts.js";
import { notifyJobPublished } from "../core/notifications.js";
import {
  isPaged,
  pageParams,
  paged,
  queryEnum,
  queryText,
  sortParams,
  querySearch,
} from "../core/pagination.js";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";

const router = Router();

const JOB_STATUSES = ["DRAFT", "PUBLISHED", "CLOSED"] as const;
const JOB_SORT_KEYS = ["createdAt", "title", "deadline", "status"] as const;

/**
 * One page of the admin job list. Search, filters and sort run in the
 * database; `stats` counts every job by status (not just the filtered set)
 * for the summary cards.
 */
async function pagedJobs(req: Request) {
  const { page, pageSize, skip, take } = pageParams(req);
  const search = querySearch(req);
  const status = queryEnum(req, "status", JOB_STATUSES);
  const departmentId = queryText(req, "departmentId");
  const { key, order } = sortParams(req, JOB_SORT_KEYS, "createdAt", "desc");

  const where: Prisma.JobWhereInput = {
    ...(status ? { status } : {}),
    ...(departmentId ? { departmentId } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
            { department: { name: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [items, total, byStatus] = await Promise.all([
    db.job.findMany({
      where,
      include: { department: true },
      // The id tie-break keeps pages stable when sort values repeat.
      orderBy: [{ [key]: order } as Prisma.JobOrderByWithRelationInput, { id: order }],
      skip,
      take,
    }),
    db.job.count({ where }),
    db.job.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const stats = { total: 0, DRAFT: 0, PUBLISHED: 0, CLOSED: 0 };
  for (const row of byStatus) {
    stats[row.status] = row._count._all;
    stats.total += row._count._all;
  }

  return paged(items, total, { page, pageSize }, { stats });
}

// ============================================
// GET ALL JOBS
// Public: Published jobs with future deadlines
// Admin/HR/Reviewer: All jobs with ?all=true
// Admin/HR/Reviewer: one page with ?all=true&page=&pageSize=
//   (+ search, status, departmentId, sort, order)
// ============================================

router.get(
  "/api/jobs",
  wrap(async (req, res) => {
    let canViewAll = false;

    const token = req.cookies?.[SESSION_COOKIE];

    if (req.query.all === "true" && token) {
      const session = await resolveSession(token);

      canViewAll =
        session.ok && ["ADMIN", "HR", "REVIEWER"].includes(session.user.role);

      // Paging is an admin-list feature: say why instead of silently
      // returning the public array in a shape the pager can't read.
      if (isPaged(req)) {
        if (!session.ok)
          return res
            .status(session.status)
            .json({ message: session.message, code: session.code });
        if (!canViewAll)
          return res.status(403).json({ message: "Permission denied" });
        return res.status(200).json(await pagedJobs(req));
      }
    } else if (req.query.all === "true" && isPaged(req)) {
      return res.status(401).json({ message: "Please log in" });
    }

    const jobs = await db.job.findMany({
      where: canViewAll
        ? undefined
        : {
            status: "PUBLISHED",
            deadline: {
              gt: new Date(),
            },
          },

      include: {
        department: true,
      },

      orderBy: {
        createdAt: "desc",
      },
    });

    return res.status(200).json(jobs);
  }),
);

// ============================================
// GET SINGLE JOB
// Public: Published jobs only
// ============================================

router.get(
  "/api/jobs/:id",
  wrap(async (req, res) => {
    const job = await db.job.findUnique({
      where: {
        id: req.params.id,
      },

      include: {
        department: true,
      },
    });

    if (!job || job.status !== "PUBLISHED") {
      return res.status(404).json({
        message: "Job not found",
      });
    }

    return res.status(200).json(job);
  }),
);

// ============================================
// CREATE JOB
// Admin / Authorized Staff
// ============================================

router.post(
  "/api/jobs",
  auth,
  roles(...staff),

  wrap(async (req, res) => {
    const data = z
      .object({
        title: z.string().trim().min(3),

        description: z.string().trim().min(10),

        requirements: z.string().optional(),

        salaryMin: z.number().int().nonnegative().nullable().optional(),

        salaryMax: z.number().int().nonnegative().nullable().optional(),

        departmentId: z.string().min(1),

        deadline: z.coerce.date(),

        employmentType: z.string().default("Full Time"),

        status: z.enum(["DRAFT", "PUBLISHED", "CLOSED"]).default("DRAFT"),

        // Empty list = the job has no shifts.
        shifts: shiftList.default([]),
      })
      .refine(
        (value) =>
          value.salaryMin == null ||
          value.salaryMax == null ||
          value.salaryMax >= value.salaryMin,
        {
          message:
            "Maximum salary must be greater than or equal to minimum salary",
          path: ["salaryMax"],
        },
      )
      .parse(req.body);

    const department = await db.department.findUnique({
      where: {
        id: data.departmentId,
      },
    });

    if (!department) {
      return res.status(404).json({
        message: "Department not found",
      });
    }

    const job = await db.job.create({
      data,
      include: {
        department: true,
      },
    });

    if (job.status === "PUBLISHED") await notifyJobPublished(job);

    return res.status(201).json({
      success: true,
      message: "Job created successfully",
      job,
    });
  }),
);

// ============================================
// UPDATE JOB
// Admin / Authorized Staff
// ============================================

router.patch(
  "/api/jobs/:id",
  auth,
  roles(...staff),

  wrap(async (req, res) => {
    const { id } = req.params;

    const existingJob = await db.job.findUnique({
      where: { id },
    });

    if (!existingJob) {
      return res.status(404).json({
        message: "Job not found",
      });
    }

    const data = z
      .object({
        title: z.string().trim().min(3).optional(),

        description: z.string().trim().min(10).optional(),

        requirements: z.string().nullable().optional(),

        salaryMin: z.number().int().nonnegative().nullable().optional(),

        salaryMax: z.number().int().nonnegative().nullable().optional(),

        departmentId: z.string().min(1).optional(),

        deadline: z.coerce.date().optional(),

        employmentType: z.string().min(1).optional(),

        status: z.enum(["DRAFT", "PUBLISHED", "CLOSED"]).optional(),

        shifts: shiftList.optional(),
      })
      .parse(req.body);

    const minimumSalary =
      data.salaryMin !== undefined ? data.salaryMin : existingJob.salaryMin;

    const maximumSalary =
      data.salaryMax !== undefined ? data.salaryMax : existingJob.salaryMax;

    if (
      minimumSalary != null &&
      maximumSalary != null &&
      maximumSalary < minimumSalary
    ) {
      return res.status(400).json({
        message:
          "Maximum salary must be greater than or equal to minimum salary",
      });
    }

    if (data.departmentId) {
      const department = await db.department.findUnique({
        where: {
          id: data.departmentId,
        },
      });

      if (!department) {
        return res.status(404).json({
          message: "Department not found",
        });
      }
    }

    const updatedJob = await db.job.update({
      where: { id },

      data,

      include: {
        department: true,
      },
    });

    // Announce a job the first time it goes live.
    if (updatedJob.status === "PUBLISHED" && existingJob.status !== "PUBLISHED")
      await notifyJobPublished(updatedJob);

    return res.status(200).json(updatedJob);
  }),
);

// ============================================
// DELETE JOB
// Admin / Authorized Staff
// Prevent deletion if applications exist
// ============================================

router.delete(
  "/api/jobs/:id",
  auth,
  roles(...staff),

  wrap(async (req, res) => {
    const { id } = req.params;

    const job = await db.job.findUnique({
      where: { id },
    });

    if (!job) {
      return res.status(404).json({
        message: "Job not found",
      });
    }

    // Check candidate applications before deletion.
    // This uses the Application model's jobId field.
    const applicationCount = await db.application.count({
      where: {
        jobId: id,
      },
    });

    if (applicationCount > 0) {
      return res.status(409).json({
        success: false,
        message:
          "This job has candidate applications and cannot be deleted. Close the job instead.",
        applicationCount,
      });
    }

    try {
      await db.job.delete({
        where: { id },
      });
    } catch (error) {
      // P2003: Foreign key constraint violation
      // P2014: Required relation violation
      if (
        error instanceof Error &&
        "code" in error &&
        (error.code === "P2003" || error.code === "P2014")
      ) {
        return res.status(409).json({
          success: false,
          message:
            "This job is linked to other recruitment records and cannot be deleted.",
        });
      }

      throw error;
    }

    return res.status(200).json({
      success: true,
      message: "Job deleted successfully",
      deletedJobId: id,
    });
  }),
);

export default router;

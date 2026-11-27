import { Router } from "express";
import {
  db,
  SECRET,
  auth,
  roles,
  staff,
  wrap,
  z,
  jwt,
} from "../core/shared.js";
import { shiftList } from "../core/shifts.js";

const router = Router();

// ============================================
// GET ALL JOBS
// Public: Published jobs with future deadlines
// Admin/HR/Reviewer: All jobs with ?all=true
// ============================================

router.get(
  "/api/jobs",
  wrap(async (req, res) => {
    let canViewAll = false;

    if (req.query.all === "true" && req.cookies?.ttouch_token) {
      try {
        const decoded = jwt.verify(req.cookies.ttouch_token, SECRET!);

        if (typeof decoded !== "string" && typeof decoded.role === "string") {
          canViewAll = ["ADMIN", "HR", "REVIEWER"].includes(decoded.role);
        }
      } catch {
        canViewAll = false;
      }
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

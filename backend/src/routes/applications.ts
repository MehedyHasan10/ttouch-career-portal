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
import { formatShift, readShifts } from "../core/shifts.js";
import { linkUserPhotos } from "../core/photos.js";
import {
  skillList,
  lastDegree,
  passingYear,
  phone,
  touchTalentPool,
} from "../core/candidate.js";

const router = Router();

router.post(
  "/api/applications",

  auth,

  wrap(async (req, res) => {
    const d = z

      .object({
        jobId: z.string(),

        resumeId: z.string(),

        coverLetter: z.string().max(5000).optional(),

        phone,

        skills: skillList,

        lastDegree,

        passingYear,

        shiftId: z.string().max(40).optional(),
      })

      .parse(req.body);

    const userId = req.user!.id;

    const [cv, job, existing] = await Promise.all([
      db.resume.findUnique({ where: { id: d.resumeId } }),
      db.job.findUnique({ where: { id: d.jobId } }),
      db.application.findUnique({
        where: { userId_jobId: { userId, jobId: d.jobId } },
        select: { id: true },
      }),
    ]);

    if (existing)
      return res.status(409).json({
        message: "You have already applied for this job",
      });

    if (!cv || cv.userId !== userId)
      return res.status(400).json({
        message: "Invalid CV",
      });

    if (!job || job.status !== "PUBLISHED" || job.deadline < new Date())
      return res.status(400).json({
        message: "Applications closed",
      });

    // Jobs with shifts require one of them; store a readable snapshot so later
    // edits to the job don't change what the candidate applied for.
    const shifts = readShifts(job.shifts);
    let shift: string | null = null;
    if (shifts.length) {
      const chosen = shifts.find((s) => s.id === d.shiftId);
      if (!chosen)
        return res.status(400).json({
          message: "Please select a valid shift for this job",
        });
      shift = formatShift(chosen);
    }

    // The form is pre-filled from the profile, so its answers are the
    // candidate's latest details; keep the profile in sync with them.
    const [application] = await db.$transaction([
      db.application.create({
        data: {
          userId,
          jobId: d.jobId,
          resumeId: d.resumeId,
          coverLetter: d.coverLetter,
          skills: d.skills,
          lastDegree: d.lastDegree,
          passingYear: d.passingYear,
          shift,
        },
      }),
      db.user.update({
        where: { id: userId },
        data: {
          phone: d.phone,
          skills: d.skills.join(", "),
          lastDegree: d.lastDegree,
          passingYear: d.passingYear,
        },
      }),
      touchTalentPool(db, userId),
    ]);

    res.status(201).json(application);
  }),
);

router.get(
  "/api/applications/mine",

  auth,

  wrap(async (req, res) =>
    res.json(
      await db.application.findMany({
        where: {
          userId: req.user!.id,
        },

        include: {
          job: {
            include: {
              department: true,
            },
          },

          resume: {
            select: {
              id: true,

              originalName: true,

              mimeType: true,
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

router.get(
  "/api/admin/applications",

  auth,

  roles("ADMIN", "HR", "REVIEWER"),

  wrap(async (_req, res) => {
    const applications = await db.application.findMany({
        include: {
          user: {
            // Not imageUrl: photos are linked below rather than embedded.
            select: {
              id: true,

              name: true,

              email: true,

              phone: true,

              headline: true,
            },
          },

          job: { include: { department: true } },

          resume: {
            select: {
              id: true,

              originalName: true,
            },
          },

          attempts: {
            select: {
              id: true,

              status: true,

              score: true,
            },
          },
        },

        orderBy: {
          createdAt: "desc",
        },
      });

    const users = await linkUserPhotos(applications.map((a) => a.user));

    res.json(applications.map((a, i) => ({ ...a, user: users[i] })));
  }),
);

router.patch(
  "/api/admin/applications/:id",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const d = z

      .object({
        status: z.enum([
          "APPLIED",

          "SHORTLISTED",

          "EXAM_INVITED",

          "EXAM_COMPLETED",

          "INTERVIEW",

          "REJECTED",

          "HIRED",
        ]),
      })

      .parse(req.body);

    res.json(
      await db.application.update({
        where: {
          id: req.params.id,
        },

        data: d,
      }),
    );
  }),
);

export default router;

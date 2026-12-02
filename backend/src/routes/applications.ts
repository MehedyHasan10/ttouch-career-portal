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
import { Prisma, type ApplicationStatus } from "@prisma/client";
import { formatShift, readShifts } from "../core/shifts.js";
import { linkUserPhotos } from "../core/photos.js";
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
import { notifyApplication, STATUS_TEMPLATES } from "../core/email/notify.js";
import { notifyStaff, notifyUsers } from "../core/notifications.js";
import { locationFields } from "../core/applicationGeo.js";
import { describeDevice } from "../core/device.js";

// What the candidate is told in-app when their application changes stage.
const STATUS_MESSAGES: Record<string, (job: string) => string> = {
  APPLIED: (job) => `Your application for ${job} is back in review.`,
  SHORTLISTED: (job) => `Good news — you have been shortlisted for ${job}.`,
  EXAM_INVITED: (job) => `You have been invited to an online exam for ${job}.`,
  EXAM_COMPLETED: (job) => `Your exam for ${job} has been received.`,
  EXAM_PASSED: (job) => `Good news — you passed the exam for ${job}.`,
  EXAM_FAILED: (job) => `Your exam for ${job} didn't reach the pass mark this time.`,
  INTERVIEW: (job) => `Your application for ${job} has moved to the interview stage.`,
  REJECTED: (job) => `Your application for ${job} was not selected this time.`,
  HIRED: (job) => `Congratulations! You have been selected for ${job}.`,
};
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
          // Approximate location for the application heatmap.
          ...locationFields(describeDevice(req).ipAddress),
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

    await notifyApplication("APPLICATION_CONFIRMATION", application.id);

    const applicant = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
    await Promise.all([
      notifyStaff(["ADMIN", "HR"], {
        type: "NEW_APPLICATION",
        section: "applications",
        title: "New application",
        body: `${applicant?.name ?? "A candidate"} applied for ${job.title}.`,
        link: "/admin/applications",
      }),
      notifyUsers([userId], {
        type: "APPLICATION_STATUS",
        title: "Application submitted",
        body: `Your application for ${job.title} was received.`,
        link: "/dashboard",
      }),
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
] as const satisfies readonly ApplicationStatus[];

/** What the admin application list returns per row. */
const adminApplicationInclude = {
  user: {
    // Not imageUrl: photos are linked rather than embedded.
    select: { id: true, name: true, email: true, phone: true, headline: true },
  },
  job: { include: { department: true } },
  resume: { select: { id: true, originalName: true } },
  attempts: { select: { id: true, status: true, score: true } },
} satisfies Prisma.ApplicationInclude;

router.get(
  "/api/admin/applications",

  auth,

  roles("ADMIN", "HR", "REVIEWER"),

  wrap(async (req, res) => {
    // Without page/pageSize this is the full list (used by the interviews
    // page and others); with them, one filtered and sorted page plus counts
    // by status of everything that matches.
    if (!isPaged(req)) {
      const applications = await db.application.findMany({
        include: adminApplicationInclude,
        orderBy: { createdAt: "desc" },
      });

      const users = await linkUserPhotos(applications.map((a) => a.user));

      return res.json(applications.map((a, i) => ({ ...a, user: users[i] })));
    }

    const params = pageParams(req);
    const search = querySearch(req);
    const status = queryEnum(req, "status", APPLICATION_STATUSES);
    const departmentId = queryText(req, "departmentId", 40);
    // The chosen shift's label; "NONE" for applications without a shift.
    const shift = queryText(req, "shift", 120);
    const createdAt = dateRange(req);
    const sort = sortParams(req, ["createdAt", "name", "status", "job"] as const, "createdAt");

    const contains = search ? { contains: search, mode: "insensitive" as const } : undefined;

    const where: Prisma.ApplicationWhereInput = {
      ...(status ? { status } : {}),
      ...(createdAt ? { createdAt } : {}),
      ...(departmentId ? { job: { departmentId } } : {}),
      ...(shift ? { shift: shift === "NONE" ? null : shift } : {}),
      ...(contains
        ? {
            OR: [
              { user: { name: contains } },
              { user: { email: contains } },
              { job: { title: contains } },
              { job: { department: { name: contains } } },
            ],
          }
        : {}),
    };

    const primary: Prisma.ApplicationOrderByWithRelationInput =
      sort.key === "name"
        ? { user: { name: sort.order } }
        : sort.key === "job"
          ? { job: { title: sort.order } }
          : { [sort.key]: sort.order };

    // Ties fall back to newest first, then id, so pages never overlap.
    const orderBy: Prisma.ApplicationOrderByWithRelationInput[] =
      sort.key === "createdAt"
        ? [primary, { id: "asc" }]
        : [primary, { createdAt: "desc" }, { id: "asc" }];

    const [applications, groups] = await Promise.all([
      db.application.findMany({
        where,
        include: adminApplicationInclude,
        orderBy,
        skip: params.skip,
        take: params.take,
      }),
      db.application.groupBy({
        by: ["status"],
        where,
        _count: { _all: true },
      }),
    ]);

    const stats = Object.fromEntries(
      APPLICATION_STATUSES.map((s) => [s, groups.find((g) => g.status === s)?._count._all ?? 0]),
    ) as Record<(typeof APPLICATION_STATUSES)[number], number>;

    // Every match is in exactly one status group.
    const total = groups.reduce((sum, g) => sum + g._count._all, 0);

    const users = await linkUserPhotos(applications.map((a) => a.user));

    res.json(
      paged(
        applications.map((a, i) => ({ ...a, user: users[i] })),
        total,
        params,
        { stats },
      ),
    );
  }),
);

// Every shift candidates have chosen, with how many applications each, for
// the Applications page filter. Registered before /api/admin/applications/:id.
router.get(
  "/api/admin/applications/shifts",

  auth,

  roles("ADMIN", "HR", "REVIEWER"),

  wrap(async (_req, res) => {
    const groups = await db.application.groupBy({ by: ["shift"], _count: { _all: true } });
    const shifts = groups
      .filter((g) => g.shift)
      .map((g) => ({ shift: g.shift!, count: g._count._all }))
      .sort((a, b) => a.shift.localeCompare(b.shift));
    res.json({ shifts, withoutShift: groups.find((g) => !g.shift)?._count._all ?? 0 });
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

          "EXAM_PASSED",

          "EXAM_FAILED",

          "INTERVIEW",

          "REJECTED",

          "HIRED",
        ]),
      })

      .parse(req.body);

    const previous = await db.application.findUnique({
      where: { id: String(req.params.id) },
      select: { status: true },
    });

    if (!previous)
      return res.status(404).json({ message: "Application not found" });

    const application = await db.application.update({
      where: {
        id: String(req.params.id),
      },

      data: d,
    });

    // Shortlisting, rejection and hiring each email the candidate once.
    const template = STATUS_TEMPLATES[d.status];

    if (template && previous.status !== d.status)
      await notifyApplication(template, application.id);

    if (previous.status !== d.status) {
      const job = await db.job.findUnique({ where: { id: application.jobId }, select: { title: true } });
      await notifyUsers([application.userId], {
        type: "APPLICATION_STATUS",
        title: "Application update",
        body: STATUS_MESSAGES[d.status](job?.title ?? "your application"),
        link: "/dashboard",
      });
    }

    res.json(application);
  }),
);

export default router;

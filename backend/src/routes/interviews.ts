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
import { Prisma, type ApplicationStatus } from "@prisma/client";
import {
  applicationVars,
  formatDateTime,
  formatTime,
  getTemplate,
  notifyApplication,
  sendTemplate,
} from "../core/email/notify.js";
import { getEmailSettings } from "../core/email/settings.js";
import {
  dateRange,
  paged,
  pageParams,
  queryEnum,
  querySearch,
  queryText,
  sortParams,
} from "../core/pagination.js";
import { HttpError } from "../core/errors.js";
import { audit } from "../core/audit.js";
import { linkUserPhotos } from "../core/photos.js";
import { notifyUsers } from "../core/notifications.js";

/** In-app notice to the candidate about their interview. */
function notifyInterview(userId: string, job: string, at: Date, meetingUrl?: string | null) {
  return notifyUsers([userId], {
    type: "INTERVIEW",
    title: "Interview scheduled",
    body: `Your interview for ${job} is on ${formatDateTime(at)}.${meetingUrl ? " Use the link to join." : ""}`,
    link: meetingUrl || "/dashboard",
  });
}

const router = Router();

router.post(
  "/api/admin/interviews",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const d = z

      .object({
        applicationId: z.string(),

        scheduledAt: z.coerce.date(),

        meetingUrl: z.string().url().optional(),

        notes: z.string().optional(),
      })

      .parse(req.body);

    const interview = await db.interview.create({
      data: d,
    });

    await db.application.update({
      where: {
        id: d.applicationId,
      },

      data: {
        status: "INTERVIEW",
      },
    });

    const scheduledFor = await db.application.findUnique({
      where: { id: d.applicationId },
      select: { userId: true, job: { select: { title: true } } },
    });
    if (scheduledFor) await notifyInterview(scheduledFor.userId, scheduledFor.job.title, d.scheduledAt, d.meetingUrl);

    await notifyApplication("INTERVIEW_INVITATION", d.applicationId, {
      interview_date: formatDateTime(d.scheduledAt),

      interview_link: d.meetingUrl || "Will be shared before the interview",

      interview_notes: d.notes || "",
    });

    res.status(201).json(interview);
  }),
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
] as const;

// Statuses that move to INTERVIEW when an interview is scheduled; hired or
// rejected applications keep their outcome.
const BEFORE_INTERVIEW: ApplicationStatus[] = ["APPLIED", "SHORTLISTED", "EXAM_INVITED", "EXAM_COMPLETED", "EXAM_PASSED", "EXAM_FAILED"];

const MAX_BATCH = 500;

/** Applications with a reviewed exam attempt that reached the pass mark. */
async function passedApplicationIds(examId?: string) {
  const rows = await db.$queryRaw<{ applicationId: string }[]>`
    SELECT DISTINCT a."applicationId"
    FROM "ExamAttempt" a
    JOIN "Exam" e ON e.id = a."examId"
    WHERE a.status = 'REVIEWED'
      AND a.score IS NOT NULL
      AND a.score >= e."passMark"
      AND a."applicationId" IS NOT NULL
      ${examId ? Prisma.sql`AND a."examId" = ${examId}` : Prisma.empty}`;
  return rows.map((r) => r.applicationId);
}

/** Filters of the interview candidate list. */
async function candidateWhere(req: Request): Promise<Prisma.ApplicationWhereInput> {
  // "ANY", not "ALL": list helpers treat "ALL" as an absent filter.
  const show = queryEnum(req, "show", ["PASSED", "ANY"] as const) ?? "PASSED";
  const examId = queryText(req, "examId");
  const search = querySearch(req);
  const departmentId = queryText(req, "departmentId");
  const jobId = queryText(req, "jobId");
  const status = queryEnum(req, "status", APPLICATION_STATUSES);
  const scheduled = queryEnum(req, "scheduled", ["YES", "NO"] as const);

  // Suspended candidates can't sign in or be contacted through the portal.
  const and: Prisma.ApplicationWhereInput[] = [{ user: { bannedAt: null } }];

  if (show === "PASSED" || examId) and.push({ id: { in: await passedApplicationIds(examId) } });
  if (search)
    and.push({
      OR: [
        { user: { name: { contains: search, mode: "insensitive" } } },
        { user: { email: { contains: search, mode: "insensitive" } } },
        { job: { title: { contains: search, mode: "insensitive" } } },
      ],
    });
  if (departmentId) and.push({ job: { departmentId } });
  if (jobId) and.push({ jobId });
  if (status) and.push({ status });
  if (scheduled)
    and.push(
      scheduled === "YES"
        ? { interviews: { some: { scheduledAt: { gte: new Date() } } } }
        : { interviews: { none: { scheduledAt: { gte: new Date() } } } },
    );

  return { AND: and };
}

// Candidates to choose from when scheduling interviews: by default those who
// passed an exam, with their best passing result and any upcoming interview.
router.get(
  "/api/admin/interviews/candidates",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const params = pageParams(req);
    const where = await candidateWhere(req);
    const sort = sortParams(req, ["createdAt", "name", "job"] as const, "createdAt");
    const orderBy: Prisma.ApplicationOrderByWithRelationInput =
      sort.key === "name"
        ? { user: { name: sort.order } }
        : sort.key === "job"
          ? { job: { title: sort.order } }
          : { createdAt: sort.order };

    const now = new Date();
    const [applications, total] = await Promise.all([
      db.application.findMany({
        where,
        select: {
          id: true,
          createdAt: true,
          status: true,
          user: { select: { id: true, name: true, email: true } },
          job: { select: { id: true, title: true, department: { select: { id: true, name: true } } } },
          attempts: {
            where: { status: "REVIEWED", score: { not: null } },
            select: {
              score: true,
              exam: { select: { id: true, title: true, passMark: true, questions: { select: { marks: true } } } },
            },
          },
          interviews: {
            where: { scheduledAt: { gte: now } },
            orderBy: { scheduledAt: "asc" },
            take: 1,
            select: { id: true, scheduledAt: true },
          },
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
        applications.map(({ attempts, interviews, job, ...application }, i) => {
          // The best result that reached its exam's pass mark.
          const passed = attempts
            .filter((a) => (a.score ?? 0) >= a.exam.passMark)
            .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
          return {
            ...application,
            user: users[i],
            job: { id: job.id, title: job.title },
            department: job.department,
            exam: passed
              ? {
                  id: passed.exam.id,
                  title: passed.exam.title,
                  score: passed.score,
                  passMark: passed.exam.passMark,
                  totalMarks: passed.exam.questions.reduce((sum, q) => sum + q.marks, 0),
                }
              : null,
            upcomingInterview: interviews[0] ?? null,
          };
        }),
        total,
        params,
      ),
    );
  }),
);

// Every matching candidate without an upcoming interview, for "select all".
router.get(
  "/api/admin/interviews/candidates/ids",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const where: Prisma.ApplicationWhereInput = {
      AND: [await candidateWhere(req), { interviews: { none: { scheduledAt: { gte: new Date() } } } }],
    };

    const rows = await db.application.findMany({
      where,
      select: { id: true, user: { select: { name: true, email: true } }, job: { select: { title: true } } },
      orderBy: { createdAt: "desc" },
      take: MAX_BATCH + 1,
    });

    res.json({
      items: rows.slice(0, MAX_BATCH).map((r) => ({ id: r.id, name: r.user.name, email: r.user.email, job: r.job.title })),
      truncated: rows.length > MAX_BATCH,
    });
  }),
);

// Schedules interviews for several candidates and emails each one their own
// joining time: the first at startsAt, the next slotMinutes later, and so on
// (everyone at startsAt when slotMinutes is 0).
router.post(
  "/api/admin/interviews/bulk",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const d = z
      .object({
        applicationIds: z
          .array(z.string().min(1))
          .min(1, "Select at least one candidate")
          .max(MAX_BATCH, `You can schedule up to ${MAX_BATCH} candidates at once`),

        startsAt: z.coerce.date({ errorMap: () => ({ message: "Choose the interview date and time" }) }),

        slotMinutes: z.number().int().min(0, "Minutes per candidate can't be negative").max(480, "Minutes per candidate can be at most 480").default(0),

        meetingUrl: z
          .union([z.literal(""), z.string().trim().url("Enter a valid meeting link, e.g. https://meet.google.com/...")])
          .optional(),

        notes: z.string().trim().max(2000).optional(),
      })
      .refine((v) => v.startsAt.getTime() > Date.now() - 5 * 60_000, {
        message: "Choose an interview time in the future",
        path: ["startsAt"],
      })
      .parse(req.body);

    const [settings, template] = await Promise.all([getEmailSettings(), getTemplate("INTERVIEW_INVITATION")]);
    if (settings && !settings.notificationsEnabled)
      throw new HttpError(400, "Email notifications are turned off. Turn them on in Settings → Email Settings to send interview invitations.");
    if (!template.enabled)
      throw new HttpError(400, "The interview invitation template is turned off in Settings → Email Settings.");

    const ids = [...new Set(d.applicationIds)];
    const now = new Date();
    const applications = await db.application.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        status: true,
        user: { select: { bannedAt: true } },
        interviews: { where: { scheduledAt: { gte: now } }, select: { id: true }, take: 1 },
      },
    });
    const byId = new Map(applications.map((a) => [a.id, a]));

    const scheduled: { applicationId: string; scheduledAt: Date }[] = [];
    const skipped: { applicationId: string; reason: string }[] = [];

    for (const applicationId of ids) {
      const application = byId.get(applicationId);
      if (!application) {
        skipped.push({ applicationId, reason: "Application not found" });
        continue;
      }
      if (application.user.bannedAt) {
        skipped.push({ applicationId, reason: "Candidate account is suspended" });
        continue;
      }
      if (application.interviews.length) {
        skipped.push({ applicationId, reason: "Already has an upcoming interview" });
        continue;
      }

      // Slots follow the candidates actually scheduled, so skips leave no gaps.
      const scheduledAt = new Date(d.startsAt.getTime() + scheduled.length * d.slotMinutes * 60_000);

      const interview = await db.$transaction(async (tx) => {
        const created = await tx.interview.create({
          data: {
            applicationId,
            scheduledAt,
            slotMinutes: d.slotMinutes || null,
            meetingUrl: d.meetingUrl || null,
            notes: d.notes || null,
            scheduledById: req.user!.id,
          },
        });
        if (BEFORE_INTERVIEW.includes(application.status))
          await tx.application.update({ where: { id: applicationId }, data: { status: "INTERVIEW" } });
        return created;
      });

      try {
        const found = await applicationVars(applicationId);
        if (!found) throw new Error("Application not found");
        const ends = d.slotMinutes ? new Date(scheduledAt.getTime() + d.slotMinutes * 60_000) : null;
        const job = await sendTemplate("INTERVIEW_INVITATION", {
          to: found.application.user.email,
          userId: found.application.user.id,
          vars: {
            ...found.vars,
            interview_date: `${formatDateTime(scheduledAt)}${ends ? ` (until ${formatTime(ends)})` : ""}`,
            interview_link: d.meetingUrl || "Will be shared before the interview",
            interview_notes: d.notes || "",
          },
        });
        await db.interview.update({ where: { id: interview.id }, data: { emailJobId: job.id } });
        await notifyInterview(found.application.user.id, found.vars.job_title, scheduledAt, d.meetingUrl);
      } catch (error) {
        console.error(`[interviews] could not queue the invitation for ${applicationId}`, error);
      }

      scheduled.push({ applicationId, scheduledAt });
    }

    await audit(req, "interviews.scheduled", {
      entity: "Interview",
      details: {
        scheduled: scheduled.length,
        skipped: skipped.length,
        startsAt: d.startsAt.toISOString(),
        slotMinutes: d.slotMinutes,
      },
    });

    res.status(201).json({ scheduled, skipped });
  }),
);

// Scheduled interviews with the delivery status of each invitation email.
router.get(
  "/api/admin/interviews",

  auth,

  roles(...staff, "REVIEWER"),

  wrap(async (req, res) => {
    const params = pageParams(req);
    const search = querySearch(req);
    const when = queryEnum(req, "when", ["UPCOMING", "PAST"] as const);
    const scheduledAt = dateRange(req);
    const now = new Date();

    const where: Prisma.InterviewWhereInput = {
      AND: [
        when === "UPCOMING" ? { scheduledAt: { gte: now } } : when === "PAST" ? { scheduledAt: { lt: now } } : {},
        scheduledAt ? { scheduledAt } : {},
        search
          ? {
              application: {
                OR: [
                  { user: { name: { contains: search, mode: "insensitive" } } },
                  { user: { email: { contains: search, mode: "insensitive" } } },
                  { job: { title: { contains: search, mode: "insensitive" } } },
                ],
              },
            }
          : {},
      ],
    };
    const order = queryEnum(req, "order", ["asc", "desc"] as const) ?? (when === "PAST" ? "desc" : "asc");

    const [interviews, total, upcoming, past] = await Promise.all([
      db.interview.findMany({
        where,
        select: {
          id: true,
          scheduledAt: true,
          slotMinutes: true,
          meetingUrl: true,
          notes: true,
          emailJobId: true,
          createdAt: true,
          application: {
            select: {
              id: true,
              status: true,
              user: { select: { id: true, name: true, email: true } },
              job: { select: { title: true } },
            },
          },
        },
        orderBy: [{ scheduledAt: order }, { id: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      db.interview.count({ where }),
      db.interview.count({ where: { scheduledAt: { gte: now } } }),
      db.interview.count({ where: { scheduledAt: { lt: now } } }),
    ]);

    const jobIds = interviews.map((i) => i.emailJobId).filter((id): id is string => Boolean(id));
    const [emails, users] = await Promise.all([
      db.emailJob.findMany({ where: { id: { in: jobIds } }, select: { id: true, status: true, lastError: true, sentAt: true } }),
      linkUserPhotos(interviews.map((i) => i.application.user)),
    ]);
    const emailById = new Map(emails.map((e) => [e.id, e]));

    res.json(
      paged(
        interviews.map(({ emailJobId, application, ...interview }, i) => ({
          ...interview,
          application: { ...application, user: users[i] },
          email: emailJobId ? (emailById.get(emailJobId) ?? null) : null,
        })),
        total,
        params,
        { counts: { UPCOMING: upcoming, PAST: past } },
      ),
    );
  }),
);

export default router;

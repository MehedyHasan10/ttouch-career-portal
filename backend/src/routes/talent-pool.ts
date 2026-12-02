import { Router } from "express";
import { ApplicationStatus, type Prisma } from "@prisma/client";
import { db, auth, roles, staff, wrap, z } from "../core/shared.js";
import { isPaged, pageParams, paged, queryText, queryEnum, dateRange, sortParams, escapeLike } from "../core/pagination.js";
import { skillList, lastDegree, passingYear, phone } from "../core/candidate.js";
import { notifyStaff, notifyUsers } from "../core/notifications.js";
import { usersWithPhotos, userPhotoPath } from "../core/photos.js";

const router = Router();

// Talent pool candidates move through the same stages as applications.
const STATUSES = Object.values(ApplicationStatus);

// What the candidate is told in-app when staff change their stage.
const STATUS_MESSAGES: Record<ApplicationStatus, (department: string) => string> = {
  APPLIED: (d) => `Your talent pool profile for ${d} is back in review.`,
  SHORTLISTED: (d) => `Good news — you have been shortlisted from our talent pool for ${d}.`,
  EXAM_INVITED: (d) => `You have been invited to an online exam for ${d} from our talent pool.`,
  EXAM_COMPLETED: (d) => `Your exam for ${d} has been received.`,
  EXAM_PASSED: (d) => `Good news — you passed the exam for ${d} from our talent pool.`,
  EXAM_FAILED: (d) => `Your exam for ${d} didn't reach the pass mark this time.`,
  INTERVIEW: (d) => `Your talent pool profile for ${d} has moved to the interview stage.`,
  REJECTED: (d) => `Your talent pool profile for ${d} was not selected this time.`,
  HIRED: (d) => `Congratulations! You have been selected from our talent pool for ${d}.`,
};

const mineInclude = {
  department: { select: { id: true, name: true } },
  resume: { select: { id: true, originalName: true, mimeType: true } },
} as const;

// The signed-in candidate's talent pool submission, or null.
router.get(
  "/api/talent-pool/mine",

  auth,

  wrap(async (req, res) =>
    res.json(
      await db.talentPoolMember.findUnique({
        where: { userId: req.user!.id },
        include: mineInclude,
      }),
    ),
  ),
);

// Join the talent pool, or update an existing submission (one per candidate).
router.post(
  "/api/talent-pool",

  auth,

  wrap(async (req, res) => {
    const d = z
      .object({
        departmentId: z.string().min(1, "Select a department"),

        resumeId: z.string().min(1, "Select a CV"),

        phone,

        skills: skillList,

        lastDegree,

        passingYear,

        coverLetter: z.string().max(5000).optional(),
      })
      .parse(req.body);

    const userId = req.user!.id;

    const [department, cv, existing] = await Promise.all([
      db.department.findUnique({ where: { id: d.departmentId } }),
      db.resume.findUnique({ where: { id: d.resumeId } }),
      db.talentPoolMember.findUnique({ where: { userId }, select: { id: true } }),
    ]);

    if (!department)
      return res.status(400).json({ message: "Selected department no longer exists" });

    if (!cv || cv.userId !== userId)
      return res.status(400).json({ message: "Invalid CV" });

    const details = {
      departmentId: d.departmentId,
      resumeId: d.resumeId,
      skills: d.skills,
      lastDegree: d.lastDegree,
      passingYear: d.passingYear,
      coverLetter: d.coverLetter?.trim() || null,
      syncedAt: new Date(),
    };

    const [member] = await db.$transaction([
      db.talentPoolMember.upsert({
        where: { userId },
        create: { userId, ...details },
        update: details,
        include: mineInclude,
      }),
      // Record consent on the CV that was shared.
      db.resume.update({
        where: { id: cv.id },
        data: { consentTalentPool: true },
      }),
      // Keep the profile in sync with the details just entered.
      db.user.update({
        where: { id: userId },
        data: {
          phone: d.phone,
          skills: d.skills.join(", "),
          lastDegree: d.lastDegree,
          passingYear: d.passingYear,
        },
      }),
    ]);

    if (!existing) {
      const candidate = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
      await notifyStaff(["ADMIN", "HR"], {
        type: "TALENT_POOL",
        section: "talent-pool",
        title: "New talent pool candidate",
        body: `${candidate?.name ?? "A candidate"} joined the talent pool for ${department.name}.`,
        link: "/admin/talent-pool",
      });
    }

    res.status(existing ? 200 : 201).json(member);
  }),
);

const adminInclude = {
  department: { select: { id: true, name: true } },
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      headline: true,
      skills: true,
      lastDegree: true,
      passingYear: true,
      resumes: {
        select: {
          id: true,
          originalName: true,
          mimeType: true,
          size: true,
          isDefault: true,
          createdAt: true,
        },
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      },
    },
  },
} satisfies Prisma.TalentPoolMemberInclude;

// Full array (sorted by last update) and, with `page`/`pageSize`, the admin
// list: `search` (name, email, phone, skills, degree, department, CV file
// names), `departmentId` ("UNASSIGNED" for none), `status`, `from`/`to` on
// joinedAt and `sort` = syncedAt | joinedAt | name | status. Extra: `poolTotal`.
router.get(
  "/api/admin/talent-pool",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    // One record per candidate (userId is unique) who still has a CV, with
    // live profile data and every CV they have uploaded.
    const inPool: Prisma.TalentPoolMemberWhereInput = { user: { resumes: { some: {} } } };

    const toRows = async (members: Prisma.TalentPoolMemberGetPayload<{ include: typeof adminInclude }>[]) => {
      const withPhoto = await usersWithPhotos(members.map((m) => m.userId));
      return members.map(({ user: { resumes, ...user }, ...member }) => {
        // The CV they submitted to the pool comes first.
        const primary = resumes.find((r) => r.id === member.resumeId) || resumes[0];
        return {
          // Kept CV-shaped so preview/download act on the submitted CV.
          id: primary.id,
          memberId: member.id,
          userId: user.id,
          originalName: primary.originalName,
          mimeType: primary.mimeType,
          createdAt: member.joinedAt,
          joinedAt: member.joinedAt,
          syncedAt: member.syncedAt,
          departmentId: member.departmentId,
          department: member.department,
          skills: member.skills,
          lastDegree: member.lastDegree,
          passingYear: member.passingYear,
          coverLetter: member.coverLetter,
          status: member.status,
          submittedResumeId: member.resumeId,
          user: {
            ...user,
            imageUrl: withPhoto.has(user.id) ? userPhotoPath(user.id) : null,
          },
          resumes: [primary, ...resumes.filter((r) => r.id !== primary.id)],
        };
      });
    };

    if (!isPaged(req)) {
      const members = await db.talentPoolMember.findMany({
        where: inPool,
        include: adminInclude,
        orderBy: { syncedAt: "desc" },
      });
      res.json(await toRows(members));
      return;
    }

    const params = pageParams(req);
    const search = queryText(req, "search");
    const departmentId = queryText(req, "departmentId");
    const status = queryEnum(req, "status", STATUSES);
    const joinedAt = dateRange(req, "from", "to");
    const sort = sortParams(req, ["syncedAt", "joinedAt", "name", "status"] as const, "syncedAt", "desc");

    // Escaped for LIKE; the exact skills match below uses the raw text.
    const contains = (value: string) => ({ contains: escapeLike(value), mode: "insensitive" as const });
    const where: Prisma.TalentPoolMemberWhereInput = {
      AND: [
        inPool,
        ...(search
          ? [
              {
                OR: [
                  { user: { name: contains(search) } },
                  { user: { email: contains(search) } },
                  { user: { phone: contains(search) } },
                  // Profile skills (kept in sync on joining) match partially;
                  // the submitted skill list (String[]) only matches whole skills.
                  { user: { skills: contains(search) } },
                  { skills: { has: search } },
                  { lastDegree: contains(search) },
                  { user: { lastDegree: contains(search) } },
                  { department: { name: contains(search) } },
                  { user: { resumes: { some: { originalName: contains(search) } } } },
                ],
              },
            ]
          : []),
        ...(departmentId ? [{ departmentId: departmentId === "UNASSIGNED" ? null : departmentId }] : []),
        ...(status ? [{ status }] : []),
        ...(joinedAt ? [{ joinedAt }] : []),
      ],
    };

    const orderBy: Prisma.TalentPoolMemberOrderByWithRelationInput[] =
      sort.key === "name" ? [{ user: { name: sort.order } }] : [{ [sort.key]: sort.order }];

    const [members, total, poolTotal] = await Promise.all([
      db.talentPoolMember.findMany({
        where,
        include: adminInclude,
        orderBy: [...orderBy, { id: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      db.talentPoolMember.count({ where }),
      db.talentPoolMember.count({ where: inPool }),
    ]);

    res.json(paged(await toRows(members), total, params, { poolTotal }));
  }),
);

// Move a talent pool candidate to another stage; the candidate is notified in-app.
router.patch(
  "/api/admin/talent-pool/:id",

  auth,

  roles(...staff),

  wrap(async (req, res) => {
    const { status } = z
      .object({
        status: z.enum(STATUSES as [ApplicationStatus, ...ApplicationStatus[]], {
          errorMap: () => ({ message: "Choose a valid stage" }),
        }),
      })
      .parse(req.body);

    const previous = await db.talentPoolMember.findUnique({
      where: { id: String(req.params.id) },
      select: { status: true },
    });

    if (!previous)
      return res.status(404).json({ message: "Talent pool candidate not found" });

    const member = await db.talentPoolMember.update({
      where: { id: String(req.params.id) },
      data: { status },
      select: { id: true, userId: true, status: true, department: { select: { name: true } } },
    });

    if (previous.status !== status)
      await notifyUsers([member.userId], {
        type: "TALENT_POOL_STATUS",
        title: "Talent pool update",
        body: STATUS_MESSAGES[status](member.department?.name ?? "your preferred department"),
        link: "/talent-pool",
      });

    res.json({ id: member.id, status: member.status });
  }),
);

export default router;

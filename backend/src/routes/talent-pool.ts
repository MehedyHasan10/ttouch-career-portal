import { Router } from "express";
import { db, auth, roles, staff, wrap, z } from "../core/shared.js";
import { skillList, lastDegree, passingYear, phone } from "../core/candidate.js";
import { usersWithPhotos, userPhotoPath } from "../core/photos.js";

const router = Router();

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

    res.status(existing ? 200 : 201).json(member);
  }),
);

router.get(
  "/api/admin/talent-pool",

  auth,

  roles(...staff),

  wrap(async (_req, res) => {
    // One record per candidate (userId is unique), with live profile data and
    // every CV they have uploaded.
    const members = await db.talentPoolMember.findMany({
      include: {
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
      },
      orderBy: { syncedAt: "desc" },
    });

    const withPhoto = await usersWithPhotos(members.map((m) => m.userId));

    res.json(
      members
        .filter((m) => m.user.resumes.length > 0)
        .map(({ user: { resumes, ...user }, ...member }) => {
          // The CV they submitted to the pool comes first.
          const primary =
            resumes.find((r) => r.id === member.resumeId) || resumes[0];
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
            submittedResumeId: member.resumeId,
            user: {
              ...user,
              imageUrl: withPhoto.has(user.id) ? userPhotoPath(user.id) : null,
            },
            resumes: [primary, ...resumes.filter((r) => r.id !== primary.id)],
          };
        }),
    );
  }),
);

export default router;

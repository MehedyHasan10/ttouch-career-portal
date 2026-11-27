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

router.get(
  "/api/admin/talent-pool",

  auth,

  roles(...staff),

  wrap(async (_req, res) => {
    // One record per candidate (userId is unique), with live profile data and
    // every CV they have uploaded.
    const members = await db.talentPoolMember.findMany({
      include: {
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
            imageUrl: true,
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

    res.json(
      members
        .filter((m) => m.user.resumes.length > 0)
        .map(({ user: { resumes, ...user }, ...member }) => {
          const primary = resumes[0];
          return {
            // Kept CV-shaped so preview/download act on the default CV.
            id: primary.id,
            memberId: member.id,
            userId: user.id,
            originalName: primary.originalName,
            mimeType: primary.mimeType,
            createdAt: primary.createdAt,
            joinedAt: member.joinedAt,
            syncedAt: member.syncedAt,
            user,
            resumes,
          };
        }),
    );
  }),
);

export default router;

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
import {
  profilePhoto,
  lastDegree,
  passingYear,
  phone,
  touchTalentPool,
} from "../core/candidate.js";

const router = Router();

router.patch(
  "/api/profile",

  auth,

  wrap(async (req, res) => {
    const d = z

      .object({
        name: z.string().min(2).max(100).optional(),

        phone: phone.nullable().optional(),

        headline: z.string().max(200).nullable().optional(),

        skills: z.string().max(5000).nullable().optional(),

        education: z.string().max(10000).nullable().optional(),

        experience: z.string().max(10000).nullable().optional(),

        lastDegree: lastDegree.nullable().optional(),

        passingYear: passingYear.nullable().optional(),

        imageUrl: profilePhoto.optional(),
      })

      .parse(req.body);

    // A new photo overwrites the previous one; nothing else keeps a copy.
    const [user] = await db.$transaction([
      db.user.update({
        where: {
          id: req.user!.id,
        },

        data: d,

        select: {
          id: true,

          name: true,

          email: true,

          phone: true,

          headline: true,

          skills: true,

          education: true,

          experience: true,

          lastDegree: true,

          passingYear: true,

          imageUrl: true,
        },
      }),

      touchTalentPool(db, req.user!.id),
    ]);

    res.json(user);
  }),
);

router.get(
  "/api/profile",

  auth,

  wrap(async (req, res) =>
    res.json(
      await db.user.findUnique({
        where: {
          id: req.user!.id,
        },

        select: {
          id: true,

          name: true,

          email: true,

          phone: true,

          headline: true,

          skills: true,

          education: true,

          experience: true,

          lastDegree: true,

          passingYear: true,

          imageUrl: true,
        },
      }),
    ),
  ),
);

export default router;

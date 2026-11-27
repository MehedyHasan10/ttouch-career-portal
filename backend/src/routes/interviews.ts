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

    const application = await db.application.findUnique({
      where: {
        id: d.applicationId,
      },

      include: {
        user: true,
      },
    });

    if (application)
      await mail(
        application.user.email,

        "TTouch interview invitation",

        `Interview: ${d.scheduledAt.toISOString()}\n${d.meetingUrl || ""}`,
      );

    res.status(201).json(interview);
  }),
);

export default router;

import { Router } from "express";
import { db, auth, roles, staff, wrap, z } from "../core/shared.js";
import { sendPhoto, teamPhotoPath } from "../core/photos.js";

const router = Router();

const imageSchema = z
  .string()
  .refine(
    (value) =>
      /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value) &&
      value.length <= 1_500_000,
    "Invalid or oversized image (JPEG Base64, max 1.5 MB encoded)",
  );

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  designation: z.string().trim().min(2).max(120),
  bio: z.string().max(5000).optional(),
  imageUrl: imageSchema.optional(),
  departmentId: z.string().optional(),
  order: z.number().int().default(0),
});

const updateSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    designation: z.string().trim().min(2).max(120).optional(),
    bio: z.string().max(5000).nullable().optional(),
    imageUrl: imageSchema.nullable().optional(),
    departmentId: z.string().nullable().optional(),
    order: z.number().int().optional(),
  })
  .strict();

router.get(
  "/api/team",
  wrap(async (_req, res) => {
    // Photos are linked, not embedded; see core/photos.ts.
    const [members, withPhoto] = await Promise.all([
      db.teamMember.findMany({
        select: {
          id: true,
          name: true,
          designation: true,
          bio: true,
          departmentId: true,
          department: true,
          order: true,
        },
        orderBy: { order: "asc" },
      }),
      db.teamMember.findMany({ where: { imageUrl: { not: null } }, select: { id: true } }),
    ]);
    const photoIds = new Set(withPhoto.map((m) => m.id));
    res.json(
      members.map((m) => ({ ...m, imageUrl: photoIds.has(m.id) ? teamPhotoPath(m.id) : null })),
    );
  }),
);

router.get(
  "/api/team/:id/photo",
  wrap(async (req, res) => {
    const member = await db.teamMember.findUnique({
      where: { id: String(req.params.id) },
      select: { imageUrl: true },
    });
    sendPhoto(req, res, member?.imageUrl);
  }),
);

router.post(
  "/api/team",
  auth,
  roles(...staff),
  wrap(async (req, res) => {
    const payload = createSchema.parse(req.body);
    const member = await db.teamMember.create({ data: payload });
    res.status(201).json(member);
  }),
);

router.patch(
  "/api/team/:id",
  auth,
  roles(...staff),
  wrap(async (req, res) => {
    const payload = updateSchema.parse(req.body);
    if (Object.keys(payload).length === 0) {
      res.status(400).json({ message: "No fields supplied" });
      return;
    }
    const existing = await db.teamMember.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) {
      res.status(404).json({ message: "Team member not found" });
      return;
    }
    const member = await db.teamMember.update({
      where: { id: req.params.id },
      data: payload,
    });
    res.json(member);
  }),
);

router.delete(
  "/api/team/:id",
  auth,
  roles(...staff),
  wrap(async (req, res) => {
    const existing = await db.teamMember.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) {
      res.status(404).json({ message: "Team member not found" });
      return;
    }
    await db.teamMember.delete({ where: { id: req.params.id } });
    res.status(204).end();
  }),
);

export default router;

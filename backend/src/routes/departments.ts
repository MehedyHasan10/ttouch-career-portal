import { Router } from "express";
import { db, auth, roles, staff, wrap, z } from "../core/shared.js";

const router = Router();

router.get(
  "/api/departments",
  wrap(async (_req, res) => {
    res.json(
      await db.department.findMany({
        orderBy: { name: "asc" },
        include: { _count: { select: { jobs: true, teamMembers: true } } },
      }),
    );
  }),
);

router.post(
  "/api/departments",
  auth,
  roles(...staff),
  wrap(async (req, res) => {
    const { name } = z
      .object({ name: z.string().trim().min(2).max(100) })
      .parse(req.body);
    const existing = await db.department.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
    });
    if (existing)
      return res.status(409).json({ message: "Department already exists" });
    res.status(201).json(await db.department.create({ data: { name } }));
  }),
);

router.patch(
  "/api/departments/:id",
  auth,
  roles(...staff),
  wrap(async (req, res) => {
    const { name } = z
      .object({ name: z.string().trim().min(2).max(100) })
      .parse(req.body);
    const existing = await db.department.findFirst({
      where: {
        name: { equals: name, mode: "insensitive" },
        NOT: { id: req.params.id },
      },
    });
    if (existing)
      return res.status(409).json({ message: "Department already exists" });
    res.json(
      await db.department.update({
        where: { id: req.params.id },
        data: { name },
      }),
    );
  }),
);

router.delete(
  "/api/departments/:id",
  auth,
  roles(...staff),
  wrap(async (req, res) => {
    const department = await db.department.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { jobs: true, teamMembers: true } } },
    });
    if (!department)
      return res.status(404).json({ message: "Department not found" });
    if (department._count.jobs > 0 || department._count.teamMembers > 0) {
      return res
        .status(409)
        .json({
          message: "Cannot delete a department linked to jobs or team members",
        });
    }
    await db.department.delete({ where: { id: department.id } });
    res.json({ message: "Department deleted" });
  }),
);

export default router;

import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { db, auth, roles, staff, wrap, z } from "../core/shared.js";
import { isPaged, pageParams, paged, queryText, sortParams, querySearch } from "../core/pagination.js";

const router = Router();

const DEPARTMENT_SORT_KEYS = ["name", "jobs", "teamMembers"] as const;

// Without page/pageSize: the full list (dropdowns across the app rely on it).
// With them: one page, plus `totalDepartments` (ignoring the search) for the
// admin stat cards. Accepts search, sort (name|jobs|teamMembers) and order.
router.get(
  "/api/departments",
  wrap(async (req, res) => {
    if (isPaged(req)) {
      const { page, pageSize, skip, take } = pageParams(req);
      const search = querySearch(req);
      const { key, order } = sortParams(req, DEPARTMENT_SORT_KEYS, "name", "asc");

      const where: Prisma.DepartmentWhereInput = search
        ? { name: { contains: search, mode: "insensitive" } }
        : {};
      // Names are unique, so they also make count ties a stable order.
      const orderBy: Prisma.DepartmentOrderByWithRelationInput[] =
        key === "name"
          ? [{ name: order }]
          : [
              key === "jobs" ? { jobs: { _count: order } } : { teamMembers: { _count: order } },
              { name: "asc" },
            ];

      const [items, total, totalDepartments] = await Promise.all([
        db.department.findMany({
          where,
          orderBy,
          skip,
          take,
          include: { _count: { select: { jobs: true, teamMembers: true } } },
        }),
        db.department.count({ where }),
        db.department.count(),
      ]);

      return res.json(paged(items, total, { page, pageSize }, { totalDepartments }));
    }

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

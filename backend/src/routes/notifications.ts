import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { db, auth, wrap, z } from "../core/shared.js";
import { paged, pageParams } from "../core/pagination.js";

const router = Router();

const SECTIONS = ["applications", "talent-pool", "grading"] as const;

async function summary(userId: string) {
  const [unread, bySection] = await Promise.all([
    db.notification.count({ where: { userId, readAt: null } }),
    db.notification.groupBy({
      by: ["section"],
      where: { userId, readAt: null, section: { not: null } },
      _count: { _all: true },
    }),
  ]);
  return {
    unread,
    sections: Object.fromEntries(
      SECTIONS.map((s) => [s, bySection.find((g) => g.section === s)?._count._all ?? 0]),
    ),
  };
}

// Unread counts for the bell and the admin sidebar badges.
router.get(
  "/api/notifications/summary",

  auth,

  wrap(async (req, res) => res.json(await summary(req.user!.id))),
);

// The signed-in user's notifications, newest first.
router.get(
  "/api/notifications",

  auth,

  wrap(async (req, res) => {
    const params = pageParams(req);
    const where: Prisma.NotificationWhereInput = { userId: req.user!.id };

    const [items, total, counts] = await Promise.all([
      db.notification.findMany({
        where,
        select: { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: params.skip,
        take: params.take,
      }),
      db.notification.count({ where }),
      summary(req.user!.id),
    ]);

    res.json(paged(items, total, params, counts));
  }),
);

// Marks notifications read: given ids, one admin section, or everything.
router.post(
  "/api/notifications/read",

  auth,

  wrap(async (req, res) => {
    const d = z
      .object({
        ids: z.array(z.string().min(1)).min(1).max(500).optional(),

        section: z.enum(SECTIONS).optional(),

        all: z.boolean().optional(),
      })
      .refine((v) => Boolean(v.ids) || Boolean(v.section) || v.all === true, {
        message: "Say which notifications to mark as read",
      })
      .parse(req.body ?? {});

    await db.notification.updateMany({
      where: {
        userId: req.user!.id,
        readAt: null,
        ...(d.all ? {} : d.ids ? { id: { in: d.ids } } : { section: d.section }),
      },
      data: { readAt: new Date() },
    });

    res.json(await summary(req.user!.id));
  }),
);

export default router;

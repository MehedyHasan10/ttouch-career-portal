import { Router } from "express";
import { Role } from "@prisma/client";
import { db, auth, roles, wrap, revokeSessions, z, bcrypt } from "../core/shared.js";
import { sendPhoto } from "../core/photos.js";

const router = Router();

// User management is limited to administrators.
const adminOnly = [auth, roles("ADMIN")];

const STAFF_ROLES = ["ADMIN", "HR", "REVIEWER"] as const;

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  phone: true,
  createdAt: true,
  bannedAt: true,
  banReason: true,
  _count: { select: { applications: true } },
} as const;

const activeSessionWhere = () => ({
  revokedAt: null,
  expiresAt: { gt: new Date() },
});

const sessionSelect = {
  id: true,
  browser: true,
  os: true,
  deviceType: true,
  ipAddress: true,
  userAgent: true,
  createdAt: true,
  lastSeenAt: true,
} as const;

// A user's profile photo, for staff and for the user themselves.
router.get(
  "/api/users/:id/photo",

  auth,

  wrap(async (req, res) => {
    const id = String(req.params.id);

    if (req.user!.id !== id && !STAFF_ROLES.includes(req.user!.role as (typeof STAFF_ROLES)[number]))
      return res.status(403).json({ message: "Permission denied" });

    const user = await db.user.findUnique({ where: { id }, select: { imageUrl: true } });

    sendPhoto(req, res, user?.imageUrl);
  }),
);

/** Rejects changes that would leave no active administrator. */
async function keepsAnAdmin(userId: string) {
  const others = await db.user.count({
    where: { role: "ADMIN", bannedAt: null, id: { not: userId } },
  });
  return others > 0;
}

async function findTarget(id: string) {
  return db.user.findUnique({ where: { id }, select: { id: true, role: true } });
}

router.get(
  "/api/admin/users",

  ...adminOnly,

  wrap(async (_req, res) => {
    const users = await db.user.findMany({
      select: {
        ...userSelect,
        sessions: {
          where: activeSessionWhere(),
          select: sessionSelect,
          orderBy: { lastSeenAt: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    // Last activity across all sessions, including ended ones.
    const lastSeen = await db.session.groupBy({
      by: ["userId"],
      _max: { lastSeenAt: true },
    });
    const lastSeenByUser = new Map(lastSeen.map((s) => [s.userId, s._max.lastSeenAt]));

    res.json(
      users.map((u) => ({ ...u, lastSeenAt: lastSeenByUser.get(u.id) ?? null })),
    );
  }),
);

// Create a staff account (candidates register themselves).
router.post(
  "/api/admin/users",

  ...adminOnly,

  wrap(async (req, res) => {
    const d = z
      .object({
        name: z.string().trim().min(2, "Enter a name").max(100),

        email: z.string().trim().email("Enter a valid email"),

        password: z.string().min(8, "Use at least 8 characters").max(200),

        role: z.enum(STAFF_ROLES),
      })
      .parse(req.body);

    const email = d.email.toLowerCase();

    if (await db.user.findUnique({ where: { email } }))
      return res.status(409).json({ message: "Email already registered" });

    const user = await db.user.create({
      data: {
        name: d.name,
        email,
        role: d.role,
        passwordHash: await bcrypt.hash(d.password, 12),
      },
      select: userSelect,
    });

    res.status(201).json(user);
  }),
);

router.patch(
  "/api/admin/users/:id",

  ...adminOnly,

  wrap(async (req, res) => {
    const d = z
      .object({
        name: z.string().trim().min(2, "Enter a name").max(100).optional(),

        email: z.string().trim().email("Enter a valid email").optional(),

        // Blank keeps the current password.
        password: z
          .string()
          .max(200)
          .optional()
          .transform((v) => v || undefined)
          .refine((v) => !v || v.length >= 8, "Use at least 8 characters"),

        role: z.enum(STAFF_ROLES).optional(),
      })
      .parse(req.body);

    const target = await findTarget(String(req.params.id));

    if (!target) return res.status(404).json({ message: "User not found" });

    const isSelf = target.id === req.user!.id;

    if (d.role && d.role !== target.role) {
      if (target.role === "CANDIDATE")
        return res
          .status(400)
          .json({ message: "Candidate accounts cannot be given a staff role" });

      if (isSelf)
        return res.status(400).json({ message: "You cannot change your own role" });

      if (target.role === "ADMIN" && !(await keepsAnAdmin(target.id)))
        return res
          .status(400)
          .json({ message: "At least one active administrator is required" });
    }

    const email = d.email?.toLowerCase();

    if (email) {
      const taken = await db.user.findUnique({ where: { email }, select: { id: true } });

      if (taken && taken.id !== target.id)
        return res.status(409).json({ message: "Email already registered" });
    }

    const [user] = await db.$transaction([
      db.user.update({
        where: { id: target.id },
        data: {
          name: d.name,
          email,
          role: target.role === "CANDIDATE" ? undefined : (d.role as Role | undefined),
          ...(d.password
            ? {
                passwordHash: await bcrypt.hash(d.password, 12),
                resetTokenHash: null,
                resetExpiresAt: null,
              }
            : {}),
        },
        select: userSelect,
      }),
      // A new password signs the user out everywhere (except the admin's own
      // current session when they edit themselves).
      ...(d.password
        ? [
            revokeSessions(
              db,
              target.id,
              "PASSWORD_CHANGED",
              isSelf ? req.user!.sessionId : undefined,
            ),
          ]
        : []),
    ]);

    res.json(user);
  }),
);

// Delete a staff account. Candidates own applications, CVs and exam
// attempts, so they are suspended rather than deleted.
router.delete(
  "/api/admin/users/:id",

  ...adminOnly,

  wrap(async (req, res) => {
    const target = await findTarget(String(req.params.id));

    if (!target) return res.status(404).json({ message: "User not found" });

    if (target.id === req.user!.id)
      return res.status(400).json({ message: "You cannot delete your own account" });

    if (target.role === "CANDIDATE")
      return res
        .status(400)
        .json({ message: "Candidate accounts can be suspended, not deleted" });

    if (target.role === "ADMIN" && !(await keepsAnAdmin(target.id)))
      return res
        .status(400)
        .json({ message: "At least one active administrator is required" });

    try {
      await db.user.delete({ where: { id: target.id } });
    } catch (e: any) {
      if (e?.code === "P2003")
        return res.status(409).json({
          message: "This account has candidate records. Suspend it instead.",
        });
      throw e;
    }

    res.json({ ok: true });
  }),
);

router.post(
  "/api/admin/users/:id/ban",

  ...adminOnly,

  wrap(async (req, res) => {
    const { reason } = z
      .object({ reason: z.string().trim().max(500).optional() })
      .parse(req.body ?? {});

    const target = await findTarget(String(req.params.id));

    if (!target) return res.status(404).json({ message: "User not found" });

    if (target.id === req.user!.id)
      return res.status(400).json({ message: "You cannot suspend your own account" });

    if (target.role === "ADMIN" && !(await keepsAnAdmin(target.id)))
      return res
        .status(400)
        .json({ message: "At least one active administrator is required" });

    const [user] = await db.$transaction([
      db.user.update({
        where: { id: target.id },
        data: { bannedAt: new Date(), banReason: reason || null },
        select: userSelect,
      }),
      revokeSessions(db, target.id, "BANNED"),
    ]);

    res.json(user);
  }),
);

router.post(
  "/api/admin/users/:id/unban",

  ...adminOnly,

  wrap(async (req, res) => {
    const user = await db.user.update({
      where: { id: String(req.params.id) },
      data: { bannedAt: null, banReason: null },
      select: userSelect,
    });

    res.json(user);
  }),
);

// Sign the user out of every device.
router.post(
  "/api/admin/users/:id/sessions/revoke",

  ...adminOnly,

  wrap(async (req, res) => {
    const target = await findTarget(String(req.params.id));

    if (!target) return res.status(404).json({ message: "User not found" });

    const { count } = await revokeSessions(
      db,
      target.id,
      "ADMIN",
      target.id === req.user!.id ? req.user!.sessionId : undefined,
    );

    res.json({ revoked: count });
  }),
);

export default router;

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
  startSession,
  endSession,
  revokeSessions,
  publicUser,
  extractCV,
  evaluateAnswer,
  z,
  crypto,
  path,
  fs,
  bcrypt,
  jwt,
} from "../core/shared.js";
import { formatDateTime, sendTemplate } from "../core/email/notify.js";
import {
  profilePhoto,
  skillList,
  lastDegree,
  passingYear,
  phone,
} from "../core/candidate.js";

const router = Router();

router.get("/api/health", (_req, res) =>
  res.json({
    ok: true,
  }),
);

router.post(
  "/api/auth/register",

  wrap(async (req, res) => {
    const d = z

      .object({
        name: z.string().min(2),

        email: z.string().email(),

        password: z.string().min(8),

        imageUrl: profilePhoto,

        // Optional details carried over from an application started before sign-up.
        phone: phone.optional(),

        skills: skillList.optional(),

        lastDegree: lastDegree.optional(),

        passingYear: passingYear.optional(),
      })

      .parse(req.body);

    if (
      await db.user.findUnique({
        where: {
          email: d.email.toLowerCase(),
        },
      })
    )
      return res.status(409).json({
        message: "Email already registered",
      });

    const u = await db.user.create({
      data: {
        name: d.name,

        email: d.email.toLowerCase(),

        passwordHash: await bcrypt.hash(d.password, 12),

        imageUrl: d.imageUrl,

        phone: d.phone,

        skills: d.skills?.join(", "),

        lastDegree: d.lastDegree,

        passingYear: d.passingYear,
      },
    });

    await startSession(req, res, u);

    res.status(201).json({
      user: publicUser(u),
    });
  }),
);

router.post(
  "/api/auth/login",

  wrap(async (req, res) => {
    const d = z

      .object({
        email: z.string().email(),

        password: z.string(),
      })

      .parse(req.body);

    const u = await db.user.findUnique({
      where: {
        email: d.email.toLowerCase(),
      },
    });

    if (!u || !(await bcrypt.compare(d.password, u.passwordHash)))
      return res.status(401).json({
        message: "Invalid credentials",
      });

    if (u.bannedAt)
      return res.status(403).json({
        message: "Your account has been suspended. Please contact the recruitment team.",

        code: "ACCOUNT_SUSPENDED",
      });

    await startSession(req, res, u);

    res.json({
      user: publicUser(u),
    });
  }),
);

router.post(
  "/api/auth/logout",

  wrap(async (req, res) => {
    await endSession(req, res);

    res.json({
      ok: true,
    });
  }),
);

router.get(
  "/api/auth/me",

  auth,

  wrap(async (req, res) => {
    const u = await db.user.findUniqueOrThrow({
      where: {
        id: req.user!.id,
      },
    });

    res.json({
      user: publicUser(u),
    });
  }),
);

// The signed-in user's active sessions, current one first.
router.get(
  "/api/auth/sessions",

  auth,

  wrap(async (req, res) => {
    const sessions = await db.session.findMany({
      where: {
        userId: req.user!.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        browser: true,
        os: true,
        deviceType: true,
        ipAddress: true,
        createdAt: true,
        lastSeenAt: true,
      },
      orderBy: { lastSeenAt: "desc" },
    });

    res.json(
      sessions
        .map((s) => ({ ...s, current: s.id === req.user!.sessionId }))
        .sort((a, b) => Number(b.current) - Number(a.current)),
    );
  }),
);

// Saves the signed-in user's appearance preference.
router.patch(
  "/api/auth/preferences",

  auth,

  wrap(async (req, res) => {
    const { theme } = z
      .object({
        theme: z.enum(["system", "light", "dark", "soft", "nature", "ocean"], {
          errorMap: () => ({ message: "Theme must be light, dark, soft, nature, ocean or system" }),
        }),
      })
      .parse(req.body);

    const u = await db.user.update({
      where: { id: req.user!.id },
      data: { themePreference: theme },
    });

    res.json({ user: publicUser(u) });
  }),
);

router.post(
  "/api/auth/change-password",

  auth,

  wrap(async (req, res) => {
    const d = z
      .object({
        currentPassword: z.string().min(1, "Enter your current password"),

        newPassword: z.string().min(8, "Use at least 8 characters").max(200),
      })
      .refine((v) => v.currentPassword !== v.newPassword, {
        message: "New password must be different from the current one",
        path: ["newPassword"],
      })
      .parse(req.body);

    const u = await db.user.findUniqueOrThrow({
      where: { id: req.user!.id },
    });

    if (!(await bcrypt.compare(d.currentPassword, u.passwordHash)))
      return res.status(400).json({
        message: "Current password is incorrect",
      });

    await db.$transaction([
      db.user.update({
        where: { id: u.id },
        data: {
          passwordHash: await bcrypt.hash(d.newPassword, 12),
          // Invalidate any outstanding reset link.
          resetTokenHash: null,
          resetExpiresAt: null,
        },
      }),
      // Sign out every other device; this one stays signed in.
      revokeSessions(db, u.id, "PASSWORD_CHANGED", req.user!.sessionId),
    ]);

    res.json({ message: "Password updated" });
  }),
);

router.post(
  "/api/auth/forgot-password",

  wrap(async (req, res) => {
    const { email } = z

      .object({
        email: z.string().email(),
      })

      .parse(req.body);

    const u = await db.user.findUnique({
      where: {
        email: email.toLowerCase(),
      },
    });

    if (u) {
      const token = crypto.randomBytes(32).toString("hex");

      const expiresAt = new Date(Date.now() + 3600000);

      await db.user.update({
        where: {
          id: u.id,
        },

        data: {
          resetTokenHash: crypto

            .createHash("sha256")

            .update(token)

            .digest("hex"),

          resetExpiresAt: expiresAt,
        },
      });

      // Same server, sender and layout as every email in Email Settings.
      await sendTemplate("PASSWORD_RESET", {
        to: u.email,

        userId: u.id,

        vars: {
          user_name: u.name,

          reset_link: `${origin}/reset-password?token=${token}`,

          reset_expires: formatDateTime(expiresAt),
        },
      });
    }

    res.json({
      message: "If the account exists, reset instructions have been sent",
    });
  }),
);

router.post(
  "/api/auth/reset-password",

  wrap(async (req, res) => {
    const d = z

      .object({
        token: z.string(),

        password: z.string().min(8),
      })

      .parse(req.body);

    const hash = crypto.createHash("sha256").update(d.token).digest("hex");

    const u = await db.user.findFirst({
      where: {
        resetTokenHash: hash,

        resetExpiresAt: {
          gt: new Date(),
        },
      },
    });

    if (!u)
      return res.status(400).json({
        message: "Invalid or expired reset link",
      });

    await db.$transaction([
      db.user.update({
        where: {
          id: u.id,
        },

        data: {
          passwordHash: await bcrypt.hash(d.password, 12),

          resetTokenHash: null,

          resetExpiresAt: null,
        },
      }),

      revokeSessions(db, u.id, "PASSWORD_CHANGED"),
    ]);

    res.json({
      message: "Password updated",
    });
  }),
);

export default router;

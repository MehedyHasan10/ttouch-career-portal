import { extractCV } from "../services/cv.js";

import { evaluateAnswer } from "../services/ai.js";

import "dotenv/config";

import express, { Request, Response, NextFunction } from "express";

import cors from "cors";

import helmet from "helmet";

import compression from "compression";

import cookieParser from "cookie-parser";

import rateLimit from "express-rate-limit";

import multer from "multer";

import { PrismaClient, Role } from "@prisma/client";

import bcrypt from "bcryptjs";

import jwt from "jsonwebtoken";

import crypto from "node:crypto";

import path from "node:path";

import fs from "node:fs";

import nodemailer from "nodemailer";

import { z, ZodError } from "zod";

import { describeDevice } from "./device.js";

import { userPhotoPath } from "./photoLinks.js";

// Installs readable default validation messages for every schema.
import "./validation.js";

const db = new PrismaClient();

const app = express();

const SECRET = process.env.JWT_SECRET;

if (!SECRET || SECRET.length < 32)
  throw new Error("JWT_SECRET must be at least 32 characters");

const origin = process.env.FRONTEND_URL || "http://localhost:3000";

// Behind a reverse proxy, req.ip comes from X-Forwarded-For. By default only a
// proxy on the same machine is trusted; set TRUST_PROXY (hop count or
// addresses) for other setups.
const trustProxy = process.env.TRUST_PROXY || "loopback";

app.set("trust proxy", /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);

app.use(helmet());

// Gzip responses; the admin lists are large, repetitive JSON.
app.use(compression());

app.use(
  cors({
    origin,

    credentials: true,
  }),
);

app.use(
  express.json({
    limit: "1mb",
  }),
);

app.use(cookieParser());

// Brute-force protection for the credential endpoints only. Session checks
// such as /api/auth/me run on every page change and must not be limited.
if (process.env.NODE_ENV === "production") {
  const limiter = (limit: number, skipSuccessfulRequests: boolean) =>
    rateLimit({
      windowMs: 15 * 60 * 1000,

      limit,

      // Login counts failed attempts only, so normal sign-ins never lock anyone out.
      skipSuccessfulRequests,

      standardHeaders: "draft-7",

      legacyHeaders: false,

      handler: (_req, res) =>
        res.status(429).json({
          message: "Too many attempts. Please wait a few minutes and try again.",
        }),
    });

  app.post("/api/auth/login", limiter(10, true));

  app.post("/api/auth/change-password", limiter(10, true));

  // Account creation and reset emails count every request.
  app.post(
    ["/api/auth/register", "/api/auth/forgot-password", "/api/auth/reset-password"],

    limiter(20, false),
  );
}

const uploadDir = path.resolve("uploads");

fs.mkdirSync(uploadDir, {
  recursive: true,
});

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,

    filename: (_r, f, cb) =>
      cb(
        null,

        crypto.randomUUID() + path.extname(f.originalname).toLowerCase(),
      ),
  }),

  limits: {
    fileSize: 5 * 1024 * 1024,
  },

  fileFilter: (_r, f, cb) =>
    cb(
      null,

      [
        "application/pdf",

        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ].includes(f.mimetype),
    ),
});

type AuthReq = Request & {
  user?: {
    id: string;

    role: Role;

    sessionId: string;
  };
};

const wrap =
  (fn: (req: AuthReq, res: Response) => Promise<any>) =>
  (req: AuthReq, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res)).catch(next);

const SESSION_COOKIE = "ttouch_token";

const SESSION_MS = 7 * 86400000;

// How stale lastSeenAt may get before a request refreshes it.
const LAST_SEEN_INTERVAL_MS = 5 * 60 * 1000;

const cookieOptions = {
  httpOnly: true,

  secure: process.env.NODE_ENV === "production",

  sameSite: "lax" as const,
};

type SessionCheck =
  | { ok: true; user: NonNullable<AuthReq["user"]> }
  | { ok: false; status: number; message: string; code: string };

const expired: SessionCheck = {
  ok: false,
  status: 401,
  message: "Session expired",
  code: "SESSION_EXPIRED",
};

/**
 * Validates a token against its session row, so logouts, suspensions and
 * newer sign-ins take effect immediately. The role is read from the database
 * rather than the token, so role changes apply without signing in again.
 */
async function resolveSession(token: string): Promise<SessionCheck> {
  let payload: { id?: string; sid?: string };

  try {
    payload = jwt.verify(token, SECRET!) as typeof payload;
  } catch {
    return expired;
  }

  // Tokens issued before sessions were tracked carry no sid.
  if (!payload.sid) return expired;

  const session = await db.session.findUnique({
    where: { id: payload.sid },
    include: { user: { select: { id: true, role: true, bannedAt: true } } },
  });

  if (!session || session.userId !== payload.id || session.expiresAt <= new Date())
    return expired;

  if (session.user.bannedAt)
    return {
      ok: false,
      status: 403,
      message: "Your account has been suspended. Please contact the recruitment team.",
      code: "ACCOUNT_SUSPENDED",
    };

  if (session.revokedAt)
    return session.revokedReason === "REPLACED"
      ? {
          ok: false,
          status: 401,
          message: "You were signed out because your account was signed in on another device.",
          code: "SESSION_REPLACED",
        }
      : expired;

  if (Date.now() - session.lastSeenAt.getTime() > LAST_SEEN_INTERVAL_MS)
    void db.session
      .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
      .catch(() => {});

  return {
    ok: true,
    user: { id: session.user.id, role: session.user.role, sessionId: session.id },
  };
}

const auth = (req: AuthReq, res: Response, next: NextFunction) => {
  const token =
    req.cookies?.[SESSION_COOKIE] ||
    req.headers.authorization?.replace(/^Bearer /, "");

  if (!token)
    return res.status(401).json({
      message: "Please log in",
    });

  resolveSession(token)
    .then((result) => {
      if (!result.ok) {
        res.clearCookie(SESSION_COOKIE, cookieOptions);

        return res.status(result.status).json({
          message: result.message,

          code: result.code,
        });
      }

      req.user = result.user;

      next();
    })
    .catch(next);
};

const roles =
  (...allowed: Role[]) =>
  (req: AuthReq, res: Response, next: NextFunction) =>
    allowed.includes(req.user!.role)
      ? next()
      : res.status(403).json({
          message: "Permission denied",
        });

const staff: Role[] = ["ADMIN", "HR"];

type RevokeReason = "LOGOUT" | "REPLACED" | "BANNED" | "PASSWORD_CHANGED" | "ADMIN";

/** Ends a user's active sessions, optionally keeping one (the caller's). */
function revokeSessions(
  tx: Pick<PrismaClient, "session">,
  userId: string,
  reason: RevokeReason,
  exceptId?: string,
) {
  return tx.session.updateMany({
    where: {
      userId,

      revokedAt: null,

      ...(exceptId ? { id: { not: exceptId } } : {}),
    },

    data: { revokedAt: new Date(), revokedReason: reason },
  });
}

/**
 * Records a sign-in for this device and sets the session cookie. Candidates
 * may be signed in on one device only: a new sign-in ends their others.
 */
async function startSession(
  req: Request,

  res: Response,

  user: {
    id: string;

    role: Role;
  },
) {
  const session = await db.$transaction(async (tx) => {
    if (user.role === "CANDIDATE") await revokeSessions(tx, user.id, "REPLACED");

    return tx.session.create({
      data: {
        userId: user.id,

        ...describeDevice(req),

        expiresAt: new Date(Date.now() + SESSION_MS),
      },
    });
  });

  res.cookie(
    SESSION_COOKIE,

    // Sign only what `auth` reads. Callers pass the full DB row, and signing
    // that leaked the password hash and (with Base64 photos) produced cookies
    // too large for nginx, which answered logins with 502 Bad Gateway.
    jwt.sign({ id: user.id, sid: session.id }, SECRET!, {
      expiresIn: "7d",
    }),

    {
      ...cookieOptions,

      maxAge: SESSION_MS,
    },
  );
}

/** Revokes the request's session, if any, and clears the cookie. */
async function endSession(req: Request, res: Response) {
  const token = req.cookies?.[SESSION_COOKIE];

  if (token) {
    try {
      const { sid } = jwt.verify(token, SECRET!) as { sid?: string };

      if (sid)
        await db.session.updateMany({
          where: { id: sid, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: "LOGOUT" },
        });
    } catch {
      // An invalid or expired token has no session to end.
    }
  }

  res.clearCookie(SESSION_COOKIE, cookieOptions);
}

const publicUser = (u: any) => ({
  id: u.id,

  name: u.name,

  email: u.email,

  role: u.role,

  // A link rather than the Base64 photo: /auth/me runs on every page change.
  imageUrl: u.imageUrl ? userPhotoPath(u.id) : null,
});

async function mail(to: string, subject: string, text: string) {
  if (!process.env.SMTP_HOST) {
    console.log("[DEV EMAIL]", to, subject, text);

    return;
  }

  const tx = nodemailer.createTransport({
    host: process.env.SMTP_HOST,

    port: Number(process.env.SMTP_PORT || 587),

    secure: Number(process.env.SMTP_PORT || 587) === 465,

    auth: {
      user: process.env.SMTP_USER,

      pass: process.env.SMTP_PASS,
    },
  });

  await tx.sendMail({
    from: process.env.SMTP_FROM,

    to,

    subject,

    text,
  });
}

export {
  app,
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
  resolveSession,
  SESSION_COOKIE,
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
};

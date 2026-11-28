import { extractCV } from "../services/cv.js";

import { evaluateAnswer } from "../services/ai.js";

import "dotenv/config";

import express, { Request, Response, NextFunction } from "express";

import cors from "cors";

import helmet from "helmet";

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

const db = new PrismaClient();

const app = express();

const SECRET = process.env.JWT_SECRET;

if (!SECRET || SECRET.length < 32)
  throw new Error("JWT_SECRET must be at least 32 characters");

const origin = process.env.FRONTEND_URL || "http://localhost:3000";

app.use(helmet());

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

if (process.env.NODE_ENV === "production") {
  app.use(
    "/api/auth",

    rateLimit({
      windowMs: 15 * 60 * 1000,

      limit: 30,

      standardHeaders: "draft-7",

      legacyHeaders: false,
    }),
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
  };
};

const wrap =
  (fn: (req: AuthReq, res: Response) => Promise<any>) =>
  (req: AuthReq, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res)).catch(next);

const auth = (req: AuthReq, res: Response, next: NextFunction) => {
  try {
    const token =
      req.cookies?.ttouch_token ||
      req.headers.authorization?.replace(/^Bearer /, "");

    if (!token)
      return res.status(401).json({
        message: "Please log in",
      });

    req.user = jwt.verify(token, SECRET!) as {
      id: string;

      role: Role;
    };

    next();
  } catch {
    return res.status(401).json({
      message: "Session expired",
    });
  }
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

const setSession = (
  res: Response,

  user: {
    id: string;

    role: Role;
  },
) =>
  res.cookie(
    "ttouch_token",

    // Sign only what `auth` reads. Callers pass the full DB row, and signing
    // that leaked the password hash and (with Base64 photos) produced cookies
    // too large for nginx, which answered logins with 502 Bad Gateway.
    jwt.sign({ id: user.id, role: user.role }, SECRET!, {
      expiresIn: "7d",
    }),

    {
      httpOnly: true,

      secure: process.env.NODE_ENV === "production",

      sameSite: "lax",

      maxAge: 7 * 86400000,
    },
  );

const publicUser = (u: any) => ({
  id: u.id,

  name: u.name,

  email: u.email,

  role: u.role,

  imageUrl: u.imageUrl,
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
};

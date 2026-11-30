import { app } from "./shared.js";
import { Request, Response, NextFunction } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { formatZodError } from "./validation.js";

/** An error with an HTTP status and a message safe to show the user. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    // Machine-readable reason the frontend can act on, e.g. EXAM_ENDED.
    public code?: string,
  ) {
    super(message);
  }
}

export function registerErrorHandler() {
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) return res.status(400).json(formatZodError(err));

    if (err instanceof HttpError)
      return res.status(err.status).json({ message: err.message, ...(err.code ? { code: err.code } : {}) });

    if (err instanceof multer.MulterError)
      return res.status(400).json({
        message: err.message,
      });

    if (err.code === "P2002")
      return res.status(409).json({
        message: "Record already exists",
      });

    if (err.code === "P2025")
      return res.status(404).json({
        message: "Record not found",
      });

    console.error(err);

    res.status(500).json({
      message: "Request failed",
    });
  });
}

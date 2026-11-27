import { app } from "./shared.js";
import { Request, Response, NextFunction } from "express";
import multer from "multer";
import { ZodError } from "zod";

export function registerErrorHandler() {
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError)
      return res.status(400).json({
        message: "Validation failed",

        errors: err.flatten(),
      });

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

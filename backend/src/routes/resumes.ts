import { Router, type RequestHandler } from "express";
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
} from "../core/shared.js";
import mammoth from "mammoth";
import {
  MAX_CVS_PER_CANDIDATE,
  syncTalentPool,
} from "../core/candidate.js";

const router = Router();

const resumeFields = {
  id: true,
  originalName: true,
  createdAt: true,
  consentTalentPool: true,
  mimeType: true,
  size: true,
  isDefault: true,
} as const;

class CvLimitError extends Error {}

const cvLimitMessage = `You can upload a maximum of ${MAX_CVS_PER_CANDIDATE} CVs`;

// Cheap pre-check so a candidate at the limit isn't made to upload the file;
// the transaction below is the authoritative check.
const ensureCvSlot: RequestHandler = (req, res, next) => {
  db.resume
    .count({ where: { userId: (req as any).user.id } })
    .then((count) =>
      count >= MAX_CVS_PER_CANDIDATE
        ? res.status(400).json({ message: cvLimitMessage })
        : next(),
    )
    .catch(next);
};

router.post(
  "/api/resumes",

  auth,

  ensureCvSlot,

  upload.single("cv"),

  wrap(async (req, res) => {
    if (!req.file)
      return res.status(400).json({
        message: "PDF or DOCX CV (max 5MB) is required",
      });

    const userId = req.user!.id;
    const file = req.file;
    const consent = req.body.consentTalentPool === "true";

    let cv;
    try {
      cv = await db.$transaction(async (tx) => {
        // Lock the candidate row so concurrent uploads can't exceed the limit.
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

        const count = await tx.resume.count({ where: { userId } });
        if (count >= MAX_CVS_PER_CANDIDATE) throw new CvLimitError();

        const created = await tx.resume.create({
          data: {
            userId,

            originalName: file.originalname,

            storagePath: file.filename,

            mimeType: file.mimetype,

            size: file.size,

            consentTalentPool: consent,

            // The first CV becomes the default automatically.
            isDefault: count === 0,
          },
        });

        // Uploaded CVs are synchronised to the talent pool automatically.
        await syncTalentPool(tx, userId);

        return created;
      });
    } catch (e) {
      await fs.promises.unlink(file.path).catch(() => {});
      if (e instanceof CvLimitError)
        return res.status(400).json({ message: cvLimitMessage });
      throw e;
    }

    let parsed: any = null;

    try {
      parsed = await extractCV(
        path.join(uploadDir, cv.storagePath),

        cv.mimeType,
      );

      await db.resume.update({
        where: {
          id: cv.id,
        },

        data: {
          parsedData: parsed.fields,

          parsedText: parsed.text,
        },
      });
    } catch (e) {
      console.warn("CV extraction failed", e);
    }

    res.status(201).json({
      id: cv.id,

      originalName: cv.originalName,

      mimeType: cv.mimeType,

      size: cv.size,

      createdAt: cv.createdAt,

      isDefault: cv.isDefault,

      consentTalentPool: cv.consentTalentPool,

      parsed: parsed
        ? {
            fields: parsed.fields,

            warning: parsed.warning,
          }
        : null,
    });
  }),
);

router.get(
  "/api/resumes/mine",

  auth,

  wrap(async (req, res) => {
    const resumes = await db.resume.findMany({
      where: {
        userId: req.user!.id,
      },

      select: resumeFields,

      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    res.json(resumes);
  }),
);

// Rename only changes the display/download name; the stored file is untouched.
router.patch(
  "/api/resumes/:id",

  auth,

  wrap(async (req, res) => {
    const { name } = z
      .object({
        name: z
          .string()
          .trim()
          .min(1, "Enter a name")
          .max(120, "Name is too long")
          .refine((v) => !/[\\/:*?"<>|\x00-\x1f]/.test(v), "Name contains invalid characters"),
      })
      .parse(req.body);

    const cv = await db.resume.findUnique({ where: { id: req.params.id } });
    if (!cv || cv.userId !== req.user!.id)
      return res.status(404).json({ message: "CV not found" });

    // Always keep the real file extension so downloads open correctly.
    const extension = path.extname(cv.originalName).toLowerCase();
    const base = extension && name.toLowerCase().endsWith(extension)
      ? name.slice(0, -extension.length).trim()
      : name;
    if (!base) return res.status(400).json({ message: "Enter a name" });

    res.json(
      await db.resume.update({
        where: { id: cv.id },
        data: { originalName: base + extension },
        select: resumeFields,
      }),
    );
  }),
);

router.post(
  "/api/resumes/:id/default",

  auth,

  wrap(async (req, res) => {
    const userId = req.user!.id;
    const cv = await db.resume.findUnique({ where: { id: req.params.id } });
    if (!cv || cv.userId !== userId)
      return res.status(404).json({ message: "CV not found" });

    await db.$transaction([
      db.resume.updateMany({
        where: { userId, isDefault: true },
        data: { isDefault: false },
      }),
      db.resume.update({ where: { id: cv.id }, data: { isDefault: true } }),
    ]);

    res.json(
      await db.resume.findMany({
        where: { userId },
        select: resumeFields,
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      }),
    );
  }),
);

// PDF CV preview. Keeps the original download endpoint unchanged.
router.get(
  "/api/resumes/:id/preview",
  auth,
  wrap(async (req, res) => {
    const cv = await db.resume.findUnique({ where: { id: req.params.id } });
    if (!cv) return res.status(404).json({ message: "CV not found" });
    if (
      cv.userId !== req.user!.id &&
      !staff.includes(req.user!.role) &&
      req.user!.role !== "REVIEWER"
    )
      return res.status(403).json({ message: "Forbidden" });

    if (cv.mimeType !== "application/pdf") {
      return res
        .status(415)
        .json({ message: "Only PDF CVs support browser preview" });
    }
    const filePath = path.join(uploadDir, cv.storagePath);
    // Files are stored under generated filenames; do not accept client paths.
    await fs.promises.access(filePath, fs.constants.R_OK);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'inline; filename="candidate-cv.pdf"');
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.sendFile(filePath);
  }),
);

// DOCX CV preview rendered to HTML. Clients must display it in a sandboxed
// frame (no scripts), since the markup comes from an uploaded document.
router.get(
  "/api/resumes/:id/preview-html",
  auth,
  wrap(async (req, res) => {
    const cv = await db.resume.findUnique({ where: { id: req.params.id } });
    if (!cv) return res.status(404).json({ message: "CV not found" });
    if (
      cv.userId !== req.user!.id &&
      !staff.includes(req.user!.role) &&
      req.user!.role !== "REVIEWER"
    )
      return res.status(403).json({ message: "Forbidden" });

    if (
      cv.mimeType !==
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
      return res
        .status(415)
        .json({ message: "Only DOCX CVs support HTML preview" });

    const { value } = await mammoth.convertToHtml({
      path: path.join(uploadDir, cv.storagePath),
    });
    res.json({ html: value });
  }),
);

router.get(
  "/api/resumes/:id/download",

  auth,

  wrap(async (req, res) => {
    const cv = await db.resume.findUnique({
      where: {
        id: req.params.id,
      },
    });

    if (!cv)
      return res.status(404).json({
        message: "CV not found",
      });

    if (
      cv.userId !== req.user!.id &&
      !staff.includes(req.user!.role) &&
      req.user!.role !== "REVIEWER"
    )
      return res.status(403).json({
        message: "Forbidden",
      });

    res.download(path.join(uploadDir, cv.storagePath), cv.originalName);
  }),
);

router.get(
  "/api/resumes/:id/parsed",

  auth,

  wrap(async (req, res) => {
    const cv = await db.resume.findUnique({
      where: {
        id: req.params.id,
      },
    });

    if (!cv || (cv.userId !== req.user!.id && !staff.includes(req.user!.role)))
      return res.status(404).json({
        message: "CV not found",
      });

    res.json({
      fields: cv.parsedData,

      preview: cv.parsedText?.slice(0, 10000) || "",

      warning: "Please verify extracted details",
    });
  }),
);

export default router;

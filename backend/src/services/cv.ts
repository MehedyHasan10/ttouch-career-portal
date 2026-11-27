import fs from "node:fs/promises";
import mammoth from "mammoth";
import pdf from "pdf-parse";
import { fileTypeFromBuffer } from "file-type";
export async function extractCV(filename: string, mime: string) {
  const buffer = await fs.readFile(filename);
  const detected = await fileTypeFromBuffer(buffer);
  if (mime === "application/pdf" && detected?.mime !== "application/pdf")
    throw new Error("Invalid PDF signature");
  if (mime.includes("wordprocessingml") && detected?.mime !== "application/zip")
    throw new Error("Invalid DOCX signature");
  let text = "";
  if (mime === "application/pdf") text = (await pdf(buffer)).text;
  else if (mime.includes("wordprocessingml"))
    text = (await mammoth.extractRawText({ buffer })).value;
  else
    throw new Error(
      "Legacy .doc parsing is not supported; convert to PDF or DOCX",
    );
  text = text.replace(/\0/g, "").slice(0, 100000);
  const email =
    text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || null;
  const phone = text.match(/(?:\+?88)?01[3-9]\d{8}/)?.[0] || null;
  const lines = text
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const skills =
    lines
      .find((x) => /^skills?\s*[:\-]/i.test(x))
      ?.replace(/^skills?\s*[:\-]\s*/i, "") || null;
  return {
    text,
    fields: { name: lines[0]?.slice(0, 100) || null, email, phone, skills },
    warning: "Extracted fields are suggestions. Candidate must verify them.",
  };
}

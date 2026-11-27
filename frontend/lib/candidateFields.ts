// Shared candidate field rules. The backend enforces the same limits.

export const MAX_CVS = 3;
export const MAX_CV_SIZE = 5 * 1024 * 1024;
export const CV_EXTENSIONS = ["pdf", "docx"];

export const DEGREE_OPTIONS = [
  "SSC / O Level",
  "HSC / A Level",
  "Diploma",
  "Bachelor's (BSc / BBA / BA)",
  "Master's (MSc / MBA / MA)",
];
export const OTHER_DEGREE = "Other";

export const CURRENT_YEAR = new Date().getFullYear();
export const MIN_PASSING_YEAR = 1950;
export const MAX_PASSING_YEAR = CURRENT_YEAR + 6;
export const PASSING_YEARS = Array.from(
  { length: MAX_PASSING_YEAR - MIN_PASSING_YEAR + 1 },
  (_, i) => String(MAX_PASSING_YEAR - i),
);

export const PHONE_PATTERN = /^\+?[0-9\s\-()]{7,20}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateCvFile(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!CV_EXTENSIONS.includes(extension || ""))
    return "Only PDF and DOCX files are allowed";
  if (file.size > MAX_CV_SIZE) return "CV file must not exceed 5MB";
  return "";
}

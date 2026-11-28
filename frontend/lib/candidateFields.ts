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

export type CandidateFormValues = {
  name: string;
  email: string;
  phone: string;
  skills: string[];
  lastDegree: string;
  passingYear: string;
  coverLetter: string;
  resumeId: string;
  file: File | null;
};

export type CandidateFormErrors = Partial<
  Record<keyof CandidateFormValues | "cv", string>
>;

/** Rules shared by the job application and talent pool forms. */
export function validateCandidateFields(
  values: CandidateFormValues,
  { isGuest, canUpload }: { isGuest: boolean; canUpload: boolean },
): CandidateFormErrors {
  const errors: CandidateFormErrors = {};

  if (isGuest) {
    if (values.name.trim().length < 2) errors.name = "Enter your full name";
    if (!EMAIL_PATTERN.test(values.email.trim()))
      errors.email = "Enter a valid email address";
  }

  if (!PHONE_PATTERN.test(values.phone.trim()))
    errors.phone = "Enter a valid phone number";

  if (!values.skills.length) errors.skills = "Add at least one skill";

  if (values.lastDegree.trim().length < 2)
    errors.lastDegree = "Select or enter your last degree";

  const year = Number(values.passingYear);
  if (!values.passingYear || year < MIN_PASSING_YEAR || year > MAX_PASSING_YEAR)
    errors.passingYear = "Select your passing year";

  if (values.file) {
    const problem = canUpload
      ? validateCvFile(values.file)
      : `You already have ${MAX_CVS} CVs. Please select one of them.`;
    if (problem) errors.cv = problem;
  } else if (!values.resumeId) {
    errors.cv = "Please upload or select a CV";
  }

  if (values.coverLetter.length > 5000)
    errors.coverLetter = "Cover letter must be under 5000 characters";

  return errors;
}

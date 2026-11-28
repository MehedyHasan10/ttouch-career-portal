import { z, ZodError, ZodIssueCode } from "zod";

// Field names whose humanised form would read poorly.
const FIELD_LABELS: Record<string, string> = {
  imageUrl: "Profile photo",
  resumeId: "CV",
  jobId: "Job",
  departmentId: "Department",
  shiftId: "Shift",
  examId: "Exam",
  applicationId: "Application",
  lastDegree: "Last educational degree",
  currentPassword: "Current password",
  newPassword: "New password",
};

/** "passingYear" -> "Passing year"; uses the last named segment of the path. */
export function fieldLabel(path: (string | number)[]) {
  const key = [...path].reverse().find((p): p is string => typeof p === "string");
  if (!key) return "Value";
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  const words = key
    .replace(/Id$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const plural = (n: number | bigint, word: string) => `${n} ${word}${Number(n) === 1 ? "" : "s"}`;

// Readable defaults for Zod's built-in checks. A message given in a schema
// (e.g. .min(8, "Use at least 8 characters")) still takes precedence.
z.setErrorMap((issue, ctx) => {
  const field = fieldLabel(issue.path);

  switch (issue.code) {
    case ZodIssueCode.invalid_type:
      return {
        message:
          issue.received === "undefined" || issue.received === "null"
            ? `${field} is required`
            : `${field} must be a ${issue.expected === "string" ? "text value" : issue.expected}`,
      };

    case ZodIssueCode.too_small:
      if (issue.type === "string")
        return {
          message:
            Number(issue.minimum) <= 1
              ? `${field} is required`
              : `${field} must be at least ${plural(issue.minimum, "character")}`,
        };
      if (issue.type === "array")
        return { message: `${field} must have at least ${plural(issue.minimum, "item")}` };
      if (issue.type === "number" || issue.type === "bigint")
        return { message: `${field} must be at least ${issue.minimum}` };
      if (issue.type === "date") return { message: `${field} is too early` };
      break;

    case ZodIssueCode.too_big:
      if (issue.type === "string")
        return { message: `${field} must be at most ${plural(issue.maximum, "character")}` };
      if (issue.type === "array")
        return { message: `${field} can have at most ${plural(issue.maximum, "item")}` };
      if (issue.type === "number" || issue.type === "bigint")
        return { message: `${field} must be at most ${issue.maximum}` };
      if (issue.type === "date") return { message: `${field} is too late` };
      break;

    case ZodIssueCode.invalid_string:
      if (issue.validation === "email") return { message: "Enter a valid email address" };
      if (issue.validation === "url") return { message: `${field} must be a valid link` };
      if (issue.validation === "datetime") return { message: `${field} must be a valid date and time` };
      return { message: `${field} is not in a valid format` };

    case ZodIssueCode.invalid_enum_value:
      return { message: `${field} must be one of: ${issue.options.join(", ")}` };

    case ZodIssueCode.invalid_date:
      return { message: `${field} must be a valid date` };

    case ZodIssueCode.not_multiple_of:
      return { message: `${field} must be a multiple of ${issue.multipleOf}` };

    case ZodIssueCode.unrecognized_keys:
      return { message: `Unexpected field${issue.keys.length === 1 ? "" : "s"}: ${issue.keys.join(", ")}` };
  }

  return { message: ctx.defaultError };
});

/** API body for a failed validation: the first problem plus the full list. */
export function formatZodError(error: ZodError) {
  const errors = error.issues.map((issue) => ({
    field: issue.path.join(".") || null,
    message: issue.message,
  }));

  return {
    message: errors[0]?.message || "Please check the information you entered",
    errors,
  };
}

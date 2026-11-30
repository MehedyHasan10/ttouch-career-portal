// Built-in email templates. Admins can override subject, body and the enabled
// flag per template (EmailTemplate rows); these defaults apply otherwise and
// back the "Reset to default" action.

export const TEMPLATE_KEYS = [
  "APPLICATION_CONFIRMATION",
  "CANDIDATE_SHORTLISTED",
  "EXAM_INVITATION",
  "INTERVIEW_INVITATION",
  "APPLICATION_REJECTED",
  "EXAM_RESULT",
  "JOB_OFFER",
  "PASSWORD_RESET",
] as const;

export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export const VARIABLES: Record<string, string> = {
  candidate_name: "Candidate's full name",
  candidate_email: "Candidate's email address",
  job_title: "Position applied for",
  department: "Department of the position",
  company_name: "Company name (Email Settings)",
  application_date: "Date the application was submitted",
  application_status: "Current application status",
  portal_link: "Link to the candidate dashboard",
  exam_title: "Exam title",
  exam_link: "Personal exam access link",
  exam_link_expires: "When the exam link expires",
  exam_date: "Scheduled exam date",
  exam_duration: "Exam duration",
  exam_instructions: "Exam instructions",
  exam_score: "Score awarded",
  exam_total_marks: "Total marks available",
  exam_pass_mark: "Pass mark",
  exam_result: "Passed / Not passed",
  interview_date: "Interview date and time",
  interview_link: "Interview meeting link",
  interview_notes: "Notes for the interview",
  user_name: "Name of the account holder",
  reset_link: "Personal password reset link",
  reset_expires: "When the reset link expires",
};

const APPLICATION_VARS = [
  "candidate_name",
  "candidate_email",
  "job_title",
  "department",
  "company_name",
  "application_date",
  "application_status",
  "portal_link",
];

type TemplateDefinition = {
  name: string;
  description: string;
  // Sent automatically on a status change (governed by the notifications
  // switch), as opposed to an admin explicitly sending it.
  automatic: boolean;
  // Account emails that must always go out (e.g. password reset): sent even
  // when notifications are off, and they can't be turned off.
  required?: boolean;
  variables: string[];
  subject: string;
  body: string;
};

export const TEMPLATES: Record<TemplateKey, TemplateDefinition> = {
  APPLICATION_CONFIRMATION: {
    name: "Application confirmation",
    description: "Sent when a candidate submits a job application.",
    automatic: true,
    variables: APPLICATION_VARS,
    subject: "We received your application for {{job_title}}",
    body: `Hi {{candidate_name}},

Thank you for applying for the {{job_title}} position in our {{department}} team at {{company_name}}. We received your application on {{application_date}}.

Our recruitment team will review it and contact you about the next steps. You can follow your application at any time:
{{portal_link}}

Best regards,
{{company_name}} Recruitment Team`,
  },

  CANDIDATE_SHORTLISTED: {
    name: "Candidate shortlisting",
    description: "Sent when an application is moved to Shortlisted.",
    automatic: true,
    variables: APPLICATION_VARS,
    subject: "You've been shortlisted for {{job_title}}",
    body: `Hi {{candidate_name}},

Good news! Your application for the {{job_title}} position at {{company_name}} has been shortlisted.

We'll contact you soon with the next steps of the selection process. You can follow your progress here:
{{portal_link}}

Best regards,
{{company_name}} Recruitment Team`,
  },

  EXAM_INVITATION: {
    name: "Online exam invitation",
    description: "Sent to the candidates selected when inviting them to an online exam.",
    automatic: false,
    variables: [
      ...APPLICATION_VARS,
      "exam_title",
      "exam_link",
      "exam_link_expires",
      "exam_date",
      "exam_duration",
      "exam_instructions",
      "exam_total_marks",
      "exam_pass_mark",
    ],
    subject: "Online exam invitation: {{exam_title}}",
    body: `Hi {{candidate_name}},

As part of your application for {{job_title}} at {{company_name}}, you are invited to take an online exam.

Exam: {{exam_title}}
Date: {{exam_date}}
Duration: {{exam_duration}}

Instructions:
{{exam_instructions}}

Start the exam with your personal link (sign in with this email address):
{{exam_link}}

This link is personal and expires on {{exam_link_expires}}. Please do not share it.

Good luck,
{{company_name}} Recruitment Team`,
  },

  INTERVIEW_INVITATION: {
    name: "Interview invitation",
    description: "Sent when an interview is scheduled for an application.",
    automatic: false,
    variables: [...APPLICATION_VARS, "interview_date", "interview_link", "interview_notes"],
    subject: "Interview invitation: {{job_title}}",
    body: `Hi {{candidate_name}},

We'd like to invite you to an interview for the {{job_title}} position at {{company_name}}.

Date and time: {{interview_date}}
Meeting link: {{interview_link}}

{{interview_notes}}

Please reply to this email if you need to reschedule.

Best regards,
{{company_name}} Recruitment Team`,
  },

  APPLICATION_REJECTED: {
    name: "Application rejection",
    description: "Sent when an application is moved to Rejected.",
    automatic: true,
    variables: APPLICATION_VARS,
    subject: "Update on your application for {{job_title}}",
    body: `Hi {{candidate_name}},

Thank you for your interest in the {{job_title}} position at {{company_name}} and for the time you invested in the process.

After careful consideration, we have decided not to move forward with your application at this time. We encourage you to apply for future openings that match your profile.

We wish you every success,
{{company_name}} Recruitment Team`,
  },

  EXAM_RESULT: {
    name: "Exam result notification",
    description: "Sent when a reviewer finalizes the marks of an exam attempt.",
    automatic: true,
    variables: [
      ...APPLICATION_VARS,
      "exam_title",
      "exam_score",
      "exam_total_marks",
      "exam_pass_mark",
      "exam_result",
    ],
    subject: "Your result for {{exam_title}}",
    body: `Hi {{candidate_name}},

Your online exam "{{exam_title}}" for the {{job_title}} position has been reviewed.

Score: {{exam_score}} / {{exam_total_marks}}
Pass mark: {{exam_pass_mark}}
Result: {{exam_result}}

Our recruitment team will contact you about the next steps.

Best regards,
{{company_name}} Recruitment Team`,
  },

  PASSWORD_RESET: {
    name: "Password reset",
    description: "Sent when someone asks to reset their password on the sign-in page. Always sent.",
    automatic: true,
    required: true,
    variables: ["user_name", "reset_link", "reset_expires", "company_name", "portal_link"],
    subject: "Reset your {{company_name}} password",
    body: `Hi {{user_name}},

We received a request to reset the password of your {{company_name}} Careers account.

Choose a new password with this link:
{{reset_link}}

The link can be used once and expires on {{reset_expires}}. If you didn't ask to reset your password, you can ignore this email — your password stays the same.

{{company_name}} Recruitment Team`,
  },

  JOB_OFFER: {
    name: "Job offer notification",
    description: "Sent when an application is moved to Hired.",
    automatic: true,
    variables: APPLICATION_VARS,
    subject: "Job offer: {{job_title}} at {{company_name}}",
    body: `Hi {{candidate_name}},

Congratulations! We are delighted to offer you the {{job_title}} position in our {{department}} team at {{company_name}}.

Our team will contact you shortly with the offer details and next steps.

Welcome aboard,
{{company_name}} Recruitment Team`,
  },
};

const VARIABLE_PATTERN = /\{\{\s*([a-z_]+)\s*\}\}/g;

/** Variables used in `text` that `key`'s template doesn't support. */
export function unknownVariables(key: TemplateKey, text: string) {
  const allowed = new Set(TEMPLATES[key].variables);
  return [...new Set([...text.matchAll(VARIABLE_PATTERN)].map((m) => m[1]))].filter(
    (name) => !allowed.has(name),
  );
}

export function renderText(text: string, vars: Record<string, string | undefined>) {
  return text
    .replace(VARIABLE_PATTERN, (_m, name: string) => vars[name] ?? "")
    // Blank lines left by empty optional variables collapse to one.
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** HTML version of a rendered plain-text email: escaped, links clickable. */
export function textToHtml(text: string, companyName: string) {
  const body = escapeHtml(text)
    .replace(/https?:\/\/[^\s<]+/g, (url) => `<a href="${url}" style="color:#4338ca">${url}</a>`)
    .replace(/\n/g, "<br>");
  return `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:600px;margin:0 auto;padding:24px">
<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:28px;color:#0f172a;font-size:15px;line-height:1.6">${body}</div>
<p style="text-align:center;color:#94a3b8;font-size:12px;margin-top:16px">${escapeHtml(companyName)}</p>
</div></body></html>`;
}

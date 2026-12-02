import type { ApplicationStatus } from "@prisma/client";
import { db, origin } from "../shared.js";
import { TEMPLATES, renderText, textToHtml, type TemplateKey } from "./templates.js";
import { companyName, getEmailSettings } from "./settings.js";
import { enqueueEmail } from "./queue.js";

// Dates in emails use the company's time zone, not the server's.
const TIME_ZONE = process.env.APP_TIMEZONE || "Asia/Dhaka";

export const formatDate = (date: Date) =>
  date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: TIME_ZONE });

export const formatDateTime = (date: Date) =>
  date.toLocaleString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
    timeZoneName: "short",
  });

export const formatTime = (date: Date) =>
  date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  APPLIED: "Applied",
  SHORTLISTED: "Shortlisted",
  EXAM_INVITED: "Exam invited",
  EXAM_COMPLETED: "Exam completed",
  EXAM_PASSED: "Exam passed",
  EXAM_FAILED: "Exam failed",
  INTERVIEW: "Interview",
  REJECTED: "Rejected",
  HIRED: "Hired",
};

/** Status changes that notify the candidate, and with which template. */
export const STATUS_TEMPLATES: Partial<Record<ApplicationStatus, TemplateKey>> = {
  SHORTLISTED: "CANDIDATE_SHORTLISTED",
  REJECTED: "APPLICATION_REJECTED",
  HIRED: "JOB_OFFER",
};

/** The saved template, or the built-in default. */
export async function getTemplate(key: TemplateKey) {
  const row = await db.emailTemplate.findUnique({ where: { key } });
  const fallback = TEMPLATES[key];
  return {
    subject: row?.subject ?? fallback.subject,
    body: row?.body ?? fallback.body,
    // Required templates can't be switched off.
    enabled: fallback.required ? true : (row?.enabled ?? true),
  };
}

/** Renders a template and queues it (or records it as skipped when off). */
export async function sendTemplate(
  key: TemplateKey,
  options: {
    to: string;
    userId?: string;
    vars: Record<string, string>;
    examInvitationId?: string;
    jobId?: string;
  },
) {
  const [settings, template] = await Promise.all([getEmailSettings(), getTemplate(key)]);
  const company = companyName(settings);
  const vars = { company_name: company, portal_link: `${origin}/dashboard`, ...options.vars };
  const text = renderText(template.body, vars);

  return enqueueEmail({
    id: options.jobId,
    to: options.to,
    subject: renderText(template.subject, vars).replace(/\s+/g, " "),
    text,
    html: textToHtml(text, company),
    templateKey: key,
    category: TEMPLATES[key].required ? "account" : key === "EXAM_INVITATION" ? "invitation" : "notification",
    userId: options.userId,
    examInvitationId: options.examInvitationId,
    skipReason: TEMPLATES[key].required
      ? undefined
      : settings && !settings.notificationsEnabled
        ? "Email notifications are turned off in Email Settings"
        : !template.enabled
          ? "This email template is turned off"
          : undefined,
  });
}

/** Template variables describing an application and its candidate. */
export async function applicationVars(applicationId: string) {
  const application = await db.application.findUnique({
    where: { id: applicationId },
    include: {
      user: { select: { id: true, name: true, email: true } },
      job: { select: { title: true, department: { select: { name: true } } } },
    },
  });
  if (!application) return null;
  return {
    application,
    vars: {
      candidate_name: application.user.name,
      candidate_email: application.user.email,
      job_title: application.job.title,
      department: application.job.department?.name || "",
      application_date: formatDate(application.createdAt),
      application_status: STATUS_LABELS[application.status],
    } as Record<string, string>,
  };
}

/**
 * Template variables for a talent pool candidate, so templates written for
 * applications read naturally ("your application for our talent pool (IT)").
 */
export async function talentPoolVars(memberId: string) {
  const member = await db.talentPoolMember.findUnique({
    where: { id: memberId },
    include: {
      user: { select: { id: true, name: true, email: true } },
      department: { select: { name: true } },
    },
  });
  if (!member) return null;
  const department = member.department?.name || "";
  return {
    member,
    vars: {
      candidate_name: member.user.name,
      candidate_email: member.user.email,
      job_title: department ? `our talent pool (${department})` : "our talent pool",
      department,
      application_date: formatDate(member.joinedAt),
      application_status: STATUS_LABELS[member.status],
    } as Record<string, string>,
  };
}

/** Emails a talent pool candidate. Never throws (like notifyApplication). */
export async function notifyTalentPool(key: TemplateKey, memberId: string, extra: Record<string, string> = {}) {
  try {
    const found = await talentPoolVars(memberId);
    if (!found) return;
    await sendTemplate(key, {
      to: found.member.user.email,
      userId: found.member.user.id,
      vars: { ...found.vars, ...extra },
    });
  } catch (error) {
    console.error(`[email] could not send ${key} for talent pool member ${memberId}`, error);
  }
}

/**
 * Emails the candidate of an application. Never throws: a notification
 * problem must not undo the action that triggered it.
 */
export async function notifyApplication(key: TemplateKey, applicationId: string, extra: Record<string, string> = {}) {
  try {
    const found = await applicationVars(applicationId);
    if (!found) return;
    await sendTemplate(key, {
      to: found.application.user.email,
      userId: found.application.user.id,
      vars: { ...found.vars, ...extra },
    });
  } catch (error) {
    console.error(`[email] could not send ${key} for application ${applicationId}`, error);
  }
}

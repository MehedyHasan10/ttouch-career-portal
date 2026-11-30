import type { Role } from "@prisma/client";
import { db } from "./shared.js";

export type NotificationInput = {
  type: string;
  title: string;
  body?: string;
  link?: string;
  // Admin sidebar section the notification counts towards.
  section?: "applications" | "talent-pool" | "grading";
  // The same key is never delivered twice to a user.
  dedupeKey?: string;
};

/**
 * Creates one notification per recipient. Never throws: a notification
 * problem must not undo the action that triggered it.
 */
export async function notifyUsers(userIds: string[], notification: NotificationInput) {
  const recipients = [...new Set(userIds)];
  if (!recipients.length) return;
  try {
    await db.notification.createMany({
      data: recipients.map((userId) => ({ userId, ...notification })),
      skipDuplicates: true,
    });
  } catch (error) {
    console.error(`[notifications] could not create ${notification.type}`, error);
  }
}

/** Notifies every active staff member with one of `roles`. */
export async function notifyStaff(roles: Role[], notification: NotificationInput) {
  try {
    const staff = await db.user.findMany({
      where: { role: { in: roles }, bannedAt: null },
      select: { id: true },
    });
    await notifyUsers(staff.map((u) => u.id), notification);
  } catch (error) {
    console.error(`[notifications] could not notify staff of ${notification.type}`, error);
  }
}

/**
 * Tells candidates about a newly published job when it is relevant to them:
 * they applied to a job in the same department, or joined the talent pool
 * for it.
 */
export async function notifyJobPublished(job: { id: string; title: string; departmentId: string; deadline: Date }) {
  try {
    const [applicants, poolMembers, department] = await Promise.all([
      db.application.findMany({
        where: { job: { departmentId: job.departmentId }, user: { bannedAt: null, role: "CANDIDATE" } },
        select: { userId: true },
        distinct: ["userId"],
      }),
      db.talentPoolMember.findMany({
        where: { departmentId: job.departmentId, user: { bannedAt: null, role: "CANDIDATE" } },
        select: { userId: true },
      }),
      db.department.findUnique({ where: { id: job.departmentId }, select: { name: true } }),
    ]);

    await notifyUsers([...applicants, ...poolMembers].map((r) => r.userId), {
      type: "JOB_POSTED",
      title: `New job: ${job.title}`,
      body: `A new ${department?.name ?? ""} position is open. Apply before ${job.deadline.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`.replace("  ", " "),
      link: `/jobs/${job.id}`,
      dedupeKey: `job:${job.id}`,
    });
  } catch (error) {
    console.error(`[notifications] could not announce job ${job.id}`, error);
  }
}

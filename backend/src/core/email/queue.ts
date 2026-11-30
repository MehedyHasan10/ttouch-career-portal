import nodemailer, { type Transporter } from "nodemailer";
import type { EmailJob } from "@prisma/client";
import { db } from "../shared.js";
import { getEmailSettings, smtpConfig, type SmtpConfig } from "./settings.js";

// Emails are written to the EmailJob table and delivered by a background
// worker, so requests never wait on SMTP and failed sends are retried.

const POLL_MS = 5000;
const BATCH = 10;
// Delay before retry n (after the 1st, 2nd... failed attempt).
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000];
// A job left SENDING longer than this (e.g. the server stopped) is retried.
const STALE_LOCK_MS = 5 * 60_000;

export type NewEmail = {
  // Optional pre-generated id, so a caller can store it before delivery starts.
  id?: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
  templateKey?: string;
  category: "notification" | "invitation" | "account" | "test";
  userId?: string | null;
  examInvitationId?: string | null;
  // Record without sending (e.g. notifications switched off).
  skipReason?: string;
};

export async function enqueueEmail(email: NewEmail) {
  const { skipReason, ...data } = email;
  const job = await db.emailJob.create({
    data: skipReason ? { ...data, status: "SKIPPED", lastError: skipReason } : data,
  });
  if (!skipReason) kickQueue();
  return job;
}

/** Backwards-compatible helper for plain account emails (password reset). */
export function mail(to: string, subject: string, text: string) {
  return enqueueEmail({ to, subject, text, category: "account" });
}

let transportKey = "";
let transport: Transporter | null = null;

function transporterFor(config: SmtpConfig) {
  const key = JSON.stringify(config);
  if (!transport || key !== transportKey) {
    transport?.close();
    transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: config.requireTLS,
      auth: config.auth,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
    transportKey = key;
  }
  return transport;
}

/** Sends one message with a given configuration (used by "Send test email"). */
export async function sendWith(config: SmtpConfig, message: { to: string; subject: string; text: string; html?: string }) {
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: config.requireTLS,
    auth: config.auth,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  try {
    await transporter.verify();
    return await transporter.sendMail({ from: config.from, replyTo: config.replyTo, ...message });
  } finally {
    transporter.close();
  }
}

async function deliver(job: EmailJob) {
  const config = smtpConfig(await getEmailSettings());

  if (!config) {
    // Development without SMTP: print the email instead of failing.
    if (process.env.NODE_ENV !== "production") {
      console.log(`[DEV EMAIL] to=${job.to} subject=${job.subject}\n${job.text}\n`);
      return "console";
    }
    throw new Error("No SMTP server is configured (Settings → Email Settings)");
  }

  await transporterFor(config).sendMail({
    from: config.from,
    replyTo: config.replyTo,
    to: job.to,
    subject: job.subject,
    text: job.text,
    html: job.html || undefined,
  });
  return "smtp";
}

/** Mirrors the outcome of an invitation's latest email onto the invitation. */
async function syncInvitation(job: EmailJob, outcome: "SENT" | "FAILED" | "RETRYING", error?: string) {
  if (!job.examInvitationId) return;
  await db.examInvitation.updateMany({
    where: { id: job.examInvitationId, lastJobId: job.id },
    data:
      outcome === "SENT"
        ? { status: "SENT", sentAt: new Date(), lastError: null }
        : outcome === "FAILED"
          ? { status: "FAILED", lastError: error }
          : { lastError: error },
  });
}

async function processJob(job: EmailJob) {
  // Claim it; another worker (or server instance) may have taken it already.
  const claimed = await db.emailJob.updateMany({
    where: { id: job.id, status: "QUEUED" },
    data: { status: "SENDING", lockedAt: new Date(), attempts: { increment: 1 } },
  });
  if (!claimed.count) return;

  const attempts = job.attempts + 1;
  try {
    const transportUsed = await deliver(job);
    await db.emailJob.update({
      where: { id: job.id },
      data: { status: "SENT", sentAt: new Date(), lastError: null, lockedAt: null, transport: transportUsed },
    });
    await syncInvitation(job, "SENT");
  } catch (err) {
    const error = (err instanceof Error ? err.message : String(err)).slice(0, 2000);
    const final = attempts >= job.maxAttempts;
    await db.emailJob.update({
      where: { id: job.id },
      data: final
        ? { status: "FAILED", lastError: error, lockedAt: null }
        : {
            status: "QUEUED",
            lastError: error,
            lockedAt: null,
            nextAttemptAt: new Date(Date.now() + RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)]),
          },
    });
    await syncInvitation(job, final ? "FAILED" : "RETRYING", error);
    console.error(`[email] ${final ? "failed" : "will retry"} ${job.id} to ${job.to}: ${error}`);
  }
}

let running = false;
let again = false;

async function processDue() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    // Jobs left SENDING by an interrupted send are retried.
    await db.emailJob.updateMany({
      where: { status: "SENDING", lockedAt: { lt: new Date(Date.now() - STALE_LOCK_MS) } },
      data: { status: "QUEUED", lockedAt: null },
    });
    do {
      again = false;
      const due = await db.emailJob.findMany({
        where: { status: "QUEUED", nextAttemptAt: { lte: new Date() } },
        orderBy: { nextAttemptAt: "asc" },
        take: BATCH,
      });
      for (const job of due) await processJob(job);
      if (due.length === BATCH) again = true;
    } while (again);
  } catch (error) {
    console.error("[email] queue error", error);
  } finally {
    running = false;
  }
}

/** Processes the queue now instead of at the next poll. */
export function kickQueue() {
  setImmediate(() => void processDue());
}

export function startEmailWorker() {
  void processDue();
  setInterval(() => void processDue(), POLL_MS).unref();
}

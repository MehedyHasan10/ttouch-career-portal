import { Router } from "express";
import type { EmailSettings, Prisma } from "@prisma/client";
import { db, auth, roles, wrap, z, origin } from "../core/shared.js";
import { audit } from "../core/audit.js";
import { HttpError } from "../core/errors.js";
import { encryptSecret } from "../core/secrets.js";
import { dateRange, paged, pageParams, queryEnum, queryText, querySearch } from "../core/pagination.js";
import { companyName, ENCRYPTION_TYPES, getEmailSettings, smtpConfig } from "../core/email/settings.js";
import { kickQueue, sendWith } from "../core/email/queue.js";
import { applicationVars, getTemplate } from "../core/email/notify.js";
import { renderText, textToHtml, TEMPLATE_KEYS, TEMPLATES, unknownVariables, VARIABLES, type TemplateKey } from "../core/email/templates.js";

const router = Router();

// Email configuration and logs are limited to administrators.
const adminOnly = [auth, roles("ADMIN")];

/** Settings as the admin UI sees them: never the password itself. */
function settingsView(settings: EmailSettings | null) {
  const source = settings?.host ? "database" : process.env.SMTP_HOST ? "environment" : "none";
  return {
    notificationsEnabled: settings?.notificationsEnabled ?? true,
    host: settings?.host ?? "",
    port: settings?.port ?? null,
    username: settings?.username ?? "",
    hasPassword: Boolean(settings?.passwordEncrypted),
    encryption: settings?.encryption ?? "TLS",
    fromName: settings?.fromName ?? "",
    fromEmail: settings?.fromEmail ?? "",
    replyTo: settings?.replyTo ?? "",
    companyName: settings?.companyName ?? "",
    effectiveCompanyName: companyName(settings),
    updatedAt: settings?.updatedAt ?? null,
    // Where emails are currently sent through.
    source,
    environmentHost: source === "environment" ? process.env.SMTP_HOST : null,
  };
}

const optionalEmail = (message: string) =>
  z.union([z.literal(""), z.string().trim().toLowerCase().email(message)]).optional();

const settingsInput = z
  .object({
    notificationsEnabled: z.boolean(),

    host: z
      .union([
        z.literal(""),
        z
          .string()
          .trim()
          .max(253)
          .regex(/^[a-zA-Z0-9.-]+$/, "SMTP host must be a host name, e.g. smtp.gmail.com"),
      ])
      .optional(),

    port: z.number().int().min(1, "SMTP port must be between 1 and 65535").max(65535, "SMTP port must be between 1 and 65535").nullable().optional(),

    username: z.string().trim().max(200).optional(),

    // Blank keeps the saved password; clearPassword removes it.
    password: z.string().max(500).optional(),

    clearPassword: z.boolean().optional(),

    encryption: z.enum(ENCRYPTION_TYPES),

    fromName: z.string().trim().max(100).optional(),

    fromEmail: optionalEmail("Enter a valid sender email address"),

    replyTo: optionalEmail("Enter a valid reply-to email address"),

    companyName: z.string().trim().max(100).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.host && !v.fromEmail)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["fromEmail"],
        message: "Sender email address is required when an SMTP host is set",
      });
  });

type SettingsInput = z.infer<typeof settingsInput>;

/** The settings row these inputs describe, merged over the saved one. */
function mergeSettings(saved: EmailSettings | null, d: SettingsInput): Omit<EmailSettings, "id" | "updatedAt" | "updatedById"> {
  return {
    notificationsEnabled: d.notificationsEnabled,
    host: d.host || null,
    port: d.port ?? null,
    username: d.username || null,
    passwordEncrypted: d.clearPassword
      ? null
      : d.password
        ? encryptSecret(d.password)
        : (saved?.passwordEncrypted ?? null),
    encryption: d.encryption,
    fromName: d.fromName || null,
    fromEmail: d.fromEmail || null,
    replyTo: d.replyTo || null,
    companyName: d.companyName || null,
  };
}

router.get(
  "/api/admin/settings/email",

  ...adminOnly,

  wrap(async (_req, res) => res.json(settingsView(await getEmailSettings()))),
);

router.put(
  "/api/admin/settings/email",

  ...adminOnly,

  wrap(async (req, res) => {
    const d = settingsInput.parse(req.body);
    const saved = await getEmailSettings();
    const data = mergeSettings(saved, d);

    const settings = await db.emailSettings.upsert({
      where: { id: "default" },
      create: { id: "default", ...data, updatedById: req.user!.id },
      update: { ...data, updatedById: req.user!.id },
    });

    // Record what changed, never the password.
    const changed = (Object.keys(data) as (keyof typeof data)[]).filter(
      (key) => key !== "passwordEncrypted" && String(saved?.[key] ?? "") !== String(data[key] ?? ""),
    );
    await audit(req, "email_settings.updated", {
      entity: "EmailSettings",
      details: {
        changed,
        passwordChanged: Boolean(d.password) || Boolean(d.clearPassword && saved?.passwordEncrypted),
      },
    });

    // Queued emails may have been waiting for a working server.
    kickQueue();

    res.json(settingsView(settings));
  }),
);

// Sends a test email synchronously, with the form's (possibly unsaved) values.
router.post(
  "/api/admin/settings/email/test",

  ...adminOnly,

  wrap(async (req, res) => {
    const d = z
      .object({
        to: z.string().trim().toLowerCase().email("Enter a valid email address to send the test to"),

        settings: settingsInput.optional(),
      })
      .parse(req.body);

    const saved = await getEmailSettings();
    const candidate = d.settings
      ? ({ id: "default", updatedAt: new Date(), updatedById: null, ...mergeSettings(saved, d.settings) } as EmailSettings)
      : saved;
    const config = smtpConfig(candidate);
    if (!config) throw new HttpError(400, "Enter an SMTP host before sending a test email");

    const company = companyName(candidate);
    const text = `This is a test email from ${company}.\n\nIf you received it, your email settings work. It was sent from Settings → Email Settings.`;
    const subject = `Test email from ${company}`;

    try {
      await sendWith(config, { to: d.to, subject, text, html: textToHtml(text, company) });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      await db.emailJob.create({
        data: { to: d.to, subject, text, category: "test", status: "FAILED", attempts: 1, lastError: error, transport: "smtp", userId: req.user!.id },
      });
      await audit(req, "email_settings.test_failed", { entity: "EmailSettings", details: { to: d.to, error } });
      throw new HttpError(400, `Test email failed: ${error}`);
    }

    await db.emailJob.create({
      data: { to: d.to, subject, text, category: "test", status: "SENT", attempts: 1, sentAt: new Date(), transport: "smtp", userId: req.user!.id },
    });
    await audit(req, "email_settings.test_sent", { entity: "EmailSettings", details: { to: d.to } });

    res.json({ message: `Test email sent to ${d.to}` });
  }),
);

const templateKey = (value: unknown) =>
  z.enum(TEMPLATE_KEYS, { errorMap: () => ({ message: "Unknown email template" }) }).parse(value);

async function templateView(key: TemplateKey) {
  const [row, current] = await Promise.all([db.emailTemplate.findUnique({ where: { key } }), getTemplate(key)]);
  const definition = TEMPLATES[key];
  return {
    key,
    name: definition.name,
    description: definition.description,
    automatic: definition.automatic,
    required: Boolean(definition.required),
    variables: definition.variables.map((name) => ({ name, description: VARIABLES[name] })),
    ...current,
    customized: Boolean(row),
    updatedAt: row?.updatedAt ?? null,
  };
}

router.get(
  "/api/admin/settings/email/templates",

  ...adminOnly,

  wrap(async (_req, res) => res.json(await Promise.all(TEMPLATE_KEYS.map(templateView)))),
);

const templateInput = z.object({
  subject: z.string().trim().min(1, "Subject is required").max(200),

  body: z.string().trim().min(1, "Email body is required").max(20000),

  enabled: z.boolean(),
});

function rejectUnknownVariables(key: TemplateKey, d: { subject: string; body: string }) {
  const unknown = unknownVariables(key, `${d.subject}\n${d.body}`);
  if (unknown.length)
    throw new HttpError(
      400,
      `Unknown variable${unknown.length > 1 ? "s" : ""} for this template: ${unknown.map((v) => `{{${v}}}`).join(", ")}`,
    );
}

router.put(
  "/api/admin/settings/email/templates/:key",

  ...adminOnly,

  wrap(async (req, res) => {
    const key = templateKey(req.params.key);
    const d = templateInput.parse(req.body);
    rejectUnknownVariables(key, d);
    // Password reset and other required emails stay on.
    if (TEMPLATES[key].required) d.enabled = true;

    await db.emailTemplate.upsert({
      where: { key },
      create: { key, ...d, updatedById: req.user!.id },
      update: { ...d, updatedById: req.user!.id },
    });
    await audit(req, "email_template.updated", { entity: "EmailTemplate", entityId: key, details: { enabled: d.enabled } });

    res.json(await templateView(key));
  }),
);

router.post(
  "/api/admin/settings/email/templates/:key/reset",

  ...adminOnly,

  wrap(async (req, res) => {
    const key = templateKey(req.params.key);
    await db.emailTemplate.deleteMany({ where: { key } });
    await audit(req, "email_template.reset", { entity: "EmailTemplate", entityId: key });
    res.json(await templateView(key));
  }),
);

// Renders a draft template with the latest real application's details.
router.post(
  "/api/admin/settings/email/templates/:key/preview",

  ...adminOnly,

  wrap(async (req, res) => {
    const key = templateKey(req.params.key);
    const d = templateInput.pick({ subject: true, body: true }).parse(req.body);
    rejectUnknownVariables(key, d);

    const [settings, latest] = await Promise.all([
      getEmailSettings(),
      db.application.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true } }),
    ]);
    const found = latest ? await applicationVars(latest.id) : null;
    const company = companyName(settings);

    // Variables without a real value show as their placeholder name.
    const vars: Record<string, string> = Object.fromEntries(
      TEMPLATES[key].variables.map((name) => [name, `[${name}]`]),
    );
    Object.assign(vars, found?.vars, { company_name: company, portal_link: `${origin}/dashboard` });

    const text = renderText(d.body, vars);
    res.json({
      subject: renderText(d.subject, vars),
      text,
      html: textToHtml(text, company),
      sample: found ? `${found.vars.candidate_name} · ${found.vars.job_title}` : null,
    });
  }),
);

const EMAIL_STATUSES = ["QUEUED", "SENDING", "SENT", "FAILED", "SKIPPED"] as const;
const EMAIL_CATEGORIES = ["notification", "invitation", "account", "test"] as const;

// Email activity log.
router.get(
  "/api/admin/email/jobs",

  ...adminOnly,

  wrap(async (req, res) => {
    const params = pageParams(req);
    const status = queryEnum(req, "status", EMAIL_STATUSES);
    const category = queryEnum(req, "category", EMAIL_CATEGORIES);
    const template = queryEnum(req, "templateKey", TEMPLATE_KEYS);
    const search = querySearch(req);
    const createdAt = dateRange(req);

    const where: Prisma.EmailJobWhereInput = {
      ...(status ? { status } : {}),
      ...(category ? { category } : {}),
      ...(template ? { templateKey: template } : {}),
      ...(createdAt ? { createdAt } : {}),
      ...(search
        ? {
            OR: [
              { to: { contains: search, mode: "insensitive" } },
              { subject: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [items, total, grouped] = await Promise.all([
      db.emailJob.findMany({
        where,
        select: {
          id: true,
          to: true,
          subject: true,
          templateKey: true,
          category: true,
          status: true,
          attempts: true,
          maxAttempts: true,
          nextAttemptAt: true,
          lastError: true,
          transport: true,
          sentAt: true,
          createdAt: true,
          examInvitationId: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      db.emailJob.count({ where }),
      db.emailJob.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);

    res.json(
      paged(items, total, params, {
        counts: Object.fromEntries(EMAIL_STATUSES.map((s) => [s, grouped.find((g) => g.status === s)?._count._all ?? 0])),
      }),
    );
  }),
);

router.get(
  "/api/admin/email/jobs/:id",

  ...adminOnly,

  wrap(async (req, res) => {
    const job = await db.emailJob.findUnique({ where: { id: String(req.params.id) } });
    if (!job) throw new HttpError(404, "Email not found");
    // Exam links are personal access tokens; don't display them again.
    const redact = (text: string | null) => text?.replace(/(\/exam\/)[a-f0-9]{16,}/gi, "$1••••••••") ?? null;
    res.json({ ...job, text: redact(job.text), html: redact(job.html) });
  }),
);

router.post(
  "/api/admin/email/jobs/:id/retry",

  ...adminOnly,

  wrap(async (req, res) => {
    const job = await db.emailJob.findUnique({ where: { id: String(req.params.id) } });
    if (!job) throw new HttpError(404, "Email not found");
    if (job.status !== "FAILED") throw new HttpError(400, "Only failed emails can be retried");
    if (job.category === "invitation")
      throw new HttpError(400, "Resend exam invitations from Online Exams → History, so the candidate gets a fresh link");
    if (job.category === "test") throw new HttpError(400, "Send a new test email from the settings form instead");

    const updated = await db.emailJob.update({
      where: { id: job.id },
      data: { status: "QUEUED", attempts: 0, nextAttemptAt: new Date(), lastError: null },
    });
    await audit(req, "email.retried", { entity: "EmailJob", entityId: job.id, details: { to: job.to } });
    kickQueue();
    res.json(updated);
  }),
);

router.get(
  "/api/admin/audit-logs",

  ...adminOnly,

  wrap(async (req, res) => {
    const params = pageParams(req);
    const action = queryText(req, "action", 100);
    const search = querySearch(req);
    const createdAt = dateRange(req);

    const where: Prisma.AuditLogWhereInput = {
      ...(action ? { action } : {}),
      ...(createdAt ? { createdAt } : {}),
      ...(search
        ? {
            OR: [
              { action: { contains: search, mode: "insensitive" } },
              { entity: { contains: search, mode: "insensitive" } },
              { actor: { name: { contains: search, mode: "insensitive" } } },
              { actor: { email: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const [items, total, actions] = await Promise.all([
      db.auditLog.findMany({
        where,
        include: { actor: { select: { id: true, name: true, email: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      db.auditLog.count({ where }),
      db.auditLog.groupBy({ by: ["action"], orderBy: { action: "asc" } }),
    ]);

    res.json(paged(items, total, params, { actions: actions.map((a) => a.action) }));
  }),
);

export default router;

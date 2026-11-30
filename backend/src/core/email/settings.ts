import type { EmailSettings } from "@prisma/client";
import { db } from "../shared.js";
import { decryptSecret } from "../secrets.js";

export const ENCRYPTION_TYPES = ["NONE", "TLS", "SSL"] as const;

export type SmtpConfig = {
  host: string;
  port: number;
  // SSL: TLS from the first byte (usually 465). TLS: STARTTLS (usually 587).
  secure: boolean;
  requireTLS: boolean;
  auth?: { user: string; pass: string };
  from: string;
  replyTo?: string;
};

export function getEmailSettings() {
  return db.emailSettings.findUnique({ where: { id: "default" } });
}

export function companyName(settings: EmailSettings | null) {
  return settings?.companyName?.trim() || process.env.COMPANY_NAME || "TTouch";
}

export function formatFrom(name: string | null | undefined, address: string) {
  const clean = name?.replace(/["\r\n]/g, "").trim();
  return clean ? `"${clean}" <${address}>` : address;
}

/**
 * The SMTP server to use: Email Settings when a host is saved there,
 * otherwise the SMTP_* environment variables, otherwise none.
 */
export function smtpConfig(settings: EmailSettings | null): SmtpConfig | null {
  if (settings?.host) {
    const encryption = settings.encryption;
    const password = decryptSecret(settings.passwordEncrypted);
    const fromAddress = settings.fromEmail || settings.username || "";
    return {
      host: settings.host,
      port: settings.port || (encryption === "SSL" ? 465 : 587),
      secure: encryption === "SSL",
      requireTLS: encryption === "TLS",
      auth: settings.username ? { user: settings.username, pass: password || "" } : undefined,
      from: formatFrom(settings.fromName, fromAddress),
      replyTo: settings.replyTo || undefined,
    };
  }

  if (process.env.SMTP_HOST) {
    const port = Number(process.env.SMTP_PORT || 587);
    return {
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: false,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || "" }
        : undefined,
      from: process.env.SMTP_FROM || process.env.SMTP_USER || "",
    };
  }

  return null;
}

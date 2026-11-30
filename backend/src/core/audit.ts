import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import { db } from "./shared.js";

type AuditRequest = Request & { user?: { id: string } };

/**
 * Records an administrative action. Failures are logged, never thrown, so an
 * audit problem can't undo the action itself.
 */
export async function audit(
  req: AuditRequest,
  action: string,
  target: { entity?: string; entityId?: string; details?: Prisma.InputJsonValue } = {},
) {
  try {
    await db.auditLog.create({
      data: {
        actorId: req.user?.id ?? null,
        action,
        entity: target.entity,
        entityId: target.entityId,
        details: target.details,
        ipAddress: (req.ip || req.socket.remoteAddress || "").replace(/^::ffff:/, "") || null,
      },
    });
  } catch (error) {
    console.error("[audit] failed to record", action, error);
  }
}

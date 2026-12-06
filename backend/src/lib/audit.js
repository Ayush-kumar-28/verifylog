import { prisma } from './prisma.js';

/**
 * Records an immutable security/activity audit event without failing the caller if logging errors.
 */
export async function recordAuditLog({
  actorUserId,
  action,
  entityType,
  entityId,
  metadata,
  req,
}) {
  try {
    await prisma.auditLog.create({
      data: {
        actorUserId: actorUserId ?? null,
        action,
        entityType,
        entityId: entityId ?? null,
        metadata: metadata ?? undefined,
        ipAddress: req?.ip ?? null,
        userAgent: req?.get('user-agent') ?? null,
      },
    });
  } catch (err) {
    console.error('[AuditLog] Failed to record event:', action, err);
  }
}

import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

interface AuditInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  req?: Request;
}

/**
 * Records an immutable Phase 1 security/activity audit event without failing the caller if logging errors.
 */
export async function recordAuditLog({
  actorUserId,
  action,
  entityType,
  entityId,
  metadata,
  req,
}: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorUserId: actorUserId ?? null,
        action,
        entityType,
        entityId: entityId ?? null,
        metadata: metadata ? (metadata as Prisma.InputJsonValue) : undefined,
        ipAddress: req?.ip ?? null,
        userAgent: req?.get('user-agent') ?? null,
      },
    });
  } catch (err) {
    console.error('[AuditLog] Failed to record event:', action, err);
  }
}

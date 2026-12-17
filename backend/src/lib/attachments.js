import { prisma } from './prisma.js';

export function formatUploadedAttachment(file) {
  return {
    fileId: file.id,
    name: file.originalName,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    url: `/api/uploads/${file.id}`,
  };
}

/**
 * Resolves and verifies uploaded file IDs against the expected upload context and owner.
 */
export async function resolveUploadedAttachments({
  attachmentIds,
  contextType,
  contextId,
  contextIds,
  uploaderUserId,
  db = prisma,
}) {
  if (!Array.isArray(attachmentIds) || attachmentIds.length === 0) {
    return [];
  }

  if (attachmentIds.length > 5) {
    const err = new Error('You can attach at most 5 files per item.');
    err.statusCode = 400;
    err.status = 400;
    throw err;
  }

  const normalized = [];
  for (const rawId of attachmentIds) {
    if (typeof rawId !== 'string' || !rawId.trim()) {
      const err = new Error('Each attachment ID must be a valid string.');
      err.statusCode = 400;
      err.status = 400;
      throw err;
    }
    normalized.push(rawId.trim());
  }

  const uniqueIds = Array.from(new Set(normalized));
  const allowedContextIds =
    Array.isArray(contextIds) && contextIds.length > 0
      ? Array.from(new Set(contextIds.filter(Boolean)))
      : contextId
        ? [contextId]
        : [];

  if (allowedContextIds.length === 0) {
    const err = new Error('Upload context ID is required.');
    err.statusCode = 400;
    err.status = 400;
    throw err;
  }

  const rows = await db.uploadedFile.findMany({
    where: {
      id: { in: uniqueIds },
      contextType,
      contextId: allowedContextIds.length === 1 ? allowedContextIds[0] : { in: allowedContextIds },
      uploaderUserId,
    },
  });

  if (rows.length !== uniqueIds.length) {
    const err = new Error('One or more uploaded attachments are invalid or belong to another item.');
    err.statusCode = 400;
    err.status = 400;
    throw err;
  }

  const byId = new Map(rows.map((r) => [r.id, formatUploadedAttachment(r)]));
  return uniqueIds.map((id) => byId.get(id)).filter(Boolean);
}

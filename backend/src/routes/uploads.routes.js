import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { ContractStatus, MatchStatus, UploadContextType } from '@prisma/client';
import { env } from '../config/env.js';
import { getProjectTeamChannelContext } from '../lib/chatService.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const INLINE_SAFE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
    cb(null, `${Date.now()}-${crypto.randomBytes(10).toString('hex')}${ext}`);
  },
});

const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB per file
    files: 5,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(
        Object.assign(
          new Error(`Unsupported file type (${file.mimetype}). Allowed: images, PDF, TXT, CSV, ZIP, Office docs.`),
          { statusCode: 400 },
        ),
      );
      return;
    }
    cb(null, true);
  },
});

async function assertUploadContextAccess(contextType, contextId, userId, { isRead = false } = {}) {
  if (!contextId || typeof contextId !== 'string') {
    throw Object.assign(new Error('contextId is required'), { statusCode: 400 });
  }

  if (contextType === UploadContextType.MILESTONE) {
    const ms = await prisma.contractMilestone.findUnique({
      where: { id: contextId },
      include: {
        contract: {
          select: { clientUserId: true, freelancerUserId: true, status: true },
        },
      },
    });
    if (!ms) {
      throw Object.assign(new Error('Milestone not found'), { statusCode: 404 });
    }
    const isClient = ms.contract.clientUserId === userId;
    const isFreelancer = ms.contract.freelancerUserId === userId;
    if (!isClient && !isFreelancer) {
      throw Object.assign(new Error('You do not have access to this milestone'), { statusCode: 403 });
    }
    if (isFreelancer && ms.contract.status === ContractStatus.DRAFT) {
      throw Object.assign(new Error('Contract draft has not been sent yet'), { statusCode: 403 });
    }
    return;
  }

  if (contextType === UploadContextType.CHAT_DIRECT) {
    const conv = await prisma.conversation.findUnique({
      where: { id: contextId },
      include: { freelancerMatch: { select: { status: true } } },
    });
    if (!conv) {
      throw Object.assign(new Error('Conversation not found'), { statusCode: 404 });
    }
    if (conv.clientUserId !== userId && conv.freelancerUserId !== userId) {
      throw Object.assign(new Error('You do not have access to this conversation'), { statusCode: 403 });
    }
    if (conv.freelancerMatch?.status !== MatchStatus.ACCEPTED) {
      throw Object.assign(new Error('Chat unlocks after invitation acceptance'), { statusCode: 403 });
    }
    return;
  }

  if (contextType === UploadContextType.CHAT_TEAM) {
    if (!isRead) {
      await getProjectTeamChannelContext(contextId, userId);
      return;
    }
    const session = await prisma.ideaSession.findUnique({
      where: { id: contextId },
      select: {
        clientUserId: true,
        matches: {
          where: { status: MatchStatus.ACCEPTED },
          select: { freelancerProfile: { select: { userId: true } } },
        },
      },
    });
    if (!session) {
      throw Object.assign(new Error('Project team session not found'), { statusCode: 404 });
    }
    const isParticipant =
      session.clientUserId === userId ||
      session.matches.some((m) => m.freelancerProfile?.userId === userId);
    if (!isParticipant) {
      throw Object.assign(new Error('You do not have access to this team channel'), { statusCode: 403 });
    }
    return;
  }

  if (contextType === UploadContextType.DISPUTE) {
    const contract = await prisma.contract.findUnique({
      where: { id: contextId },
      select: {
        clientUserId: true,
        freelancerUserId: true,
        status: true,
        disputes: { select: { id: true }, take: 1 },
      },
    });
    if (contract) {
      const isClient = contract.clientUserId === userId;
      const isFreelancer = contract.freelancerUserId === userId;
      if (!isClient && !isFreelancer) {
        throw Object.assign(new Error('You do not have access to this contract'), { statusCode: 403 });
      }
      if (contract.status === ContractStatus.DRAFT) {
        throw Object.assign(new Error('Cannot upload dispute evidence for a draft contract'), { statusCode: 403 });
      }
      if (!isRead && contract.status !== ContractStatus.SIGNED_ACTIVE && contract.disputes.length === 0) {
        throw Object.assign(new Error('Dispute uploads require an active signed contract'), { statusCode: 403 });
      }
      return;
    }

    const dispute = await prisma.contractDispute.findUnique({
      where: { id: contextId },
      select: { contract: { select: { clientUserId: true, freelancerUserId: true } } },
    });
    if (!dispute) {
      throw Object.assign(new Error('Contract or dispute not found'), { statusCode: 404 });
    }
    if (
      dispute.contract.clientUserId !== userId &&
      dispute.contract.freelancerUserId !== userId
    ) {
      throw Object.assign(new Error('You do not have access to this dispute'), { statusCode: 403 });
    }
    return;
  }

  throw Object.assign(new Error('Unsupported upload contextType'), { statusCode: 400 });
}

export function formatUploadedAttachment(file) {
  return {
    fileId: file.id,
    name: file.originalName,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    url: `/api/uploads/${file.id}`,
  };
}

const router = Router();

router.post(
  '/',
  requireAuth,
  (req, res, next) => {
    uploadMiddleware.array('files', 5)(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ error: 'Each file must be 10 MB or smaller.' });
          return;
        }
        res.status(err.statusCode || 400).json({ error: err.message || 'File upload failed' });
        return;
      }
      next();
    });
  },
  async (req, res, next) => {
    const uploadedDiskFiles = Array.isArray(req.files) ? req.files : [];
    const cleanupDisk = () => {
      for (const f of uploadedDiskFiles) {
        fs.unlink(f.path, () => {});
      }
    };

    try {
      const contextTypeRaw = String(req.body?.contextType || '').trim();
      const contextId = String(req.body?.contextId || '').trim();
      if (!Object.values(UploadContextType).includes(contextTypeRaw)) {
        cleanupDisk();
        res.status(400).json({ error: 'Invalid upload contextType' });
        return;
      }
      if (uploadedDiskFiles.length === 0) {
        res.status(400).json({ error: 'Select at least one file to upload' });
        return;
      }

      await assertUploadContextAccess(contextTypeRaw, contextId, req.user.id);

      const savedRows = await prisma.$transaction(
        uploadedDiskFiles.map((file) =>
          prisma.uploadedFile.create({
            data: {
              uploaderUserId: req.user.id,
              contextType: contextTypeRaw,
              contextId,
              originalName: path.basename(file.originalname || 'attachment').slice(0, 180),
              mimeType: file.mimetype,
              sizeBytes: file.size,
              storageKey: file.filename,
            },
          }),
        ),
      );

      res.status(201).json({
        files: savedRows.map(formatUploadedAttachment),
      });
    } catch (err) {
      cleanupDisk();
      next(err);
    }
  },
);

router.get('/:fileId', async (req, res, next) => {
  try {
    let userId = null;
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ')
      ? header.slice('Bearer '.length).trim()
      : typeof req.query.token === 'string'
        ? req.query.token.trim()
        : '';

    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    try {
      const decoded = jwt.verify(token, env.jwtSecret);
      if (typeof decoded?.sub !== 'string' || !decoded.sub.trim()) {
        res.status(401).json({ error: 'Invalid token subject' });
        return;
      }
      userId = decoded.sub;
    } catch {
      res.status(401).json({ error: 'Invalid or expired token' });
      return;
    }

    const requester = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, isActive: true, emailVerified: true },
    });
    if (!requester || !requester.isActive) {
      res.status(401).json({ error: 'Invalid or inactive account' });
      return;
    }
    if (env.requireEmailVerification && !requester.emailVerified) {
      res.status(403).json({ error: 'Email verification required', code: 'EMAIL_NOT_VERIFIED' });
      return;
    }

    const file = await prisma.uploadedFile.findUnique({
      where: { id: req.params.fileId },
    });
    if (!file) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    if (file.uploaderUserId !== userId) {
      await assertUploadContextAccess(file.contextType, file.contextId, userId, { isRead: true });
    }

    const diskPath = path.resolve(UPLOADS_DIR, path.basename(file.storageKey));
    if (!fs.existsSync(diskPath)) {
      res.status(404).json({ error: 'File no longer exists on server' });
      return;
    }

    const forceDownload = req.query.download === '1';
    const disposition =
      !forceDownload && INLINE_SAFE_MIMES.has(file.mimeType) ? 'inline' : 'attachment';
    const safeName = file.originalName.replace(/["\r\n\\]/g, '_');

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile(diskPath);
  } catch (err) {
    next(err);
  }
});

export default router;

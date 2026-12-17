import { Router } from 'express';
import { z } from 'zod';
import {
  IdeaMessageRole,
  IdeaStatus,
  Prisma,
  RoleType,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { buildIdeaBriefPdfBuffer } from '../lib/pdfGenerator.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { orchestrateIdeaTurn } from '../services/ai/orchestrator.js';

const router = Router();

const createIdeaSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(140).optional().or(z.literal('')),
  rawIdea: z.string().trim().min(15, 'Please explain your idea in at least 15 characters').max(4000),
  category: z.string().trim().max(80).optional().or(z.literal('')),
  budgetHint: z.string().trim().max(80).optional().or(z.literal('')),
  timelineHint: z.string().trim().max(80).optional().or(z.literal('')),
});

const sendMessageSchema = z.object({
  content: z.string().trim().min(2, 'Message cannot be empty').max(3000),
});

const updateIdeaSchema = z.object({
  title: z.string().trim().min(3).max(140).optional(),
  status: z.enum([IdeaStatus.ARCHIVED]).optional(),
  budgetHint: z.string().trim().max(80).optional().nullable(),
  timelineHint: z.string().trim().max(80).optional().nullable(),
});

function deriveTitle(rawIdea, providedTitle) {
  const cleaned = providedTitle?.trim();
  if (cleaned) return cleaned;
  const firstLine = rawIdea.split(/[\n.!?]/)[0]?.trim() || rawIdea.trim();
  if (firstLine.length <= 64) return firstLine;
  return `${firstLine.slice(0, 61).trim()}...`;
}

router.use(requireAuth, requireRole(RoleType.CLIENT));

router.get('/', async (req, res, next) => {
  try {
    const clientUserId = req.user.id;
    const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
    const validStatus =
      statusParam && Object.values(IdeaStatus).includes(statusParam)
        ? statusParam
        : undefined;

    const sessions = await prisma.ideaSession.findMany({
      where: {
        clientUserId,
        ...(validStatus ? { status: validStatus } : { status: { not: IdeaStatus.ARCHIVED } }),
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: { select: { messages: true } },
      },
    });

    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = createIdeaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const clientUserId = req.user.id;
    const { rawIdea, category, budgetHint, timelineHint } = parsed.data;
    const title = deriveTitle(rawIdea, parsed.data.title);

    const clientProfile = await prisma.clientProfile.findUnique({
      where: { userId: clientUserId },
    });

    const turnResult = await orchestrateIdeaTurn({
      clientUserId,
      title,
      rawIdea,
      category: category || null,
      budgetHint: budgetHint || null,
      timelineHint: timelineHint || null,
      previousMemoryRaw: null,
      previousBriefRaw: null,
      lastQuestionKey: null,
      history: [],
      latestUserMessage: rawIdea,
      client: {
        fullName: req.user.fullName,
        companyName: clientProfile?.companyName,
        industry: clientProfile?.industry,
        preferredBudgetRange: clientProfile?.preferredBudgetRange,
      },
    });

    const initialStatus =
      turnResult.responseType === 'PROJECT_BRIEF'
        ? IdeaStatus.BRIEF_READY
        : IdeaStatus.IN_DISCOVERY;

    const session = await prisma.$transaction(async (tx) => {
      const created = await tx.ideaSession.create({
        data: {
          clientUserId,
          title: parsed.data.title?.trim() || turnResult.structuredBrief.projectTitle || title,
          rawIdea,
          category: category || null,
          budgetHint: budgetHint || null,
          timelineHint: timelineHint || null,
          status: initialStatus,
          projectMemory: turnResult.projectMemory,
          structuredBrief: turnResult.structuredBrief,
          lastQuestionKey: turnResult.activeQuestionKey,
          aiProvider: turnResult.provider,
        },
      });

      await tx.ideaMessage.create({
        data: {
          sessionId: created.id,
          role: IdeaMessageRole.USER,
          content: rawIdea,
        },
      });

      await tx.ideaMessage.create({
        data: {
          sessionId: created.id,
          role: IdeaMessageRole.ASSISTANT,
          content: turnResult.assistantReply,
          responseType: turnResult.responseType,
          questionKey: turnResult.activeQuestionKey,
          suggestedQuestions: turnResult.suggestedQuestions,
          memorySnapshot: turnResult.projectMemory,
          briefSnapshot: turnResult.structuredBrief,
        },
      });

      return tx.ideaSession.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          messages: { orderBy: { createdAt: 'asc' } },
          _count: { select: { messages: true } },
        },
      });
    });

    await recordAuditLog({
      actorUserId: clientUserId,
      action: 'IDEA_SESSION_CREATED',
      entityType: 'IdeaSession',
      entityId: session.id,
      metadata: {
        title: session.title,
        provider: turnResult.provider,
        responseType: turnResult.responseType,
        activeQuestionKey: turnResult.activeQuestionKey,
      },
      req,
    });

    res.status(201).json({ session });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const clientUserId = req.user.id;
    const session = await prisma.ideaSession.findUnique({
      where: { id: req.params.id },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        _count: { select: { messages: true } },
      },
    });

    if (!session) {
      res.status(404).json({ error: 'Idea session not found' });
      return;
    }
    if (session.clientUserId !== clientUserId) {
      res.status(403).json({ error: 'You do not have access to this idea session' });
      return;
    }

    res.json({ session });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/pdf', async (req, res, next) => {
  try {
    const session = await prisma.ideaSession.findUnique({
      where: { id: req.params.id },
      include: {
        client: { select: { id: true, fullName: true } },
      },
    });
    if (!session) {
      res.status(404).json({ error: 'Idea session not found' });
      return;
    }
    if (session.clientUserId !== req.user.id) {
      res.status(403).json({ error: 'You do not have access to this idea session' });
      return;
    }

    const pdfBuffer = await buildIdeaBriefPdfBuffer(session);
    const safeTitle = (session.title || 'project-brief')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'project-brief';

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="verifylog-brief-${safeTitle}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/messages', async (req, res, next) => {
  try {
    const parsed = sendMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const clientUserId = req.user.id;
    const [existing, clientProfile] = await Promise.all([
      prisma.ideaSession.findUnique({
        where: { id: req.params.id },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
      }),
      prisma.clientProfile.findUnique({
        where: { userId: clientUserId },
      }),
    ]);

    if (!existing) {
      res.status(404).json({ error: 'Idea session not found' });
      return;
    }
    if (existing.clientUserId !== clientUserId) {
      res.status(403).json({ error: 'You do not have access to this idea session' });
      return;
    }
    if (existing.status === IdeaStatus.ARCHIVED) {
      res.status(409).json({ error: 'Cannot send messages to an archived idea session' });
      return;
    }

    const latestUserMessage = parsed.data.content;
    const turnResult = await orchestrateIdeaTurn({
      sessionId: existing.id,
      clientUserId,
      sessionStatus: existing.status,
      title: existing.title,
      rawIdea: existing.rawIdea,
      category: existing.category,
      budgetHint: existing.budgetHint,
      timelineHint: existing.timelineHint,
      previousMemoryRaw: existing.projectMemory,
      previousBriefRaw: existing.structuredBrief,
      lastQuestionKey: existing.lastQuestionKey,
      history: existing.messages.map((m) => ({
        role: m.role,
        content: m.content,
        questionKey: m.questionKey,
      })),
      latestUserMessage,
      client: {
        fullName: req.user.fullName,
        companyName: clientProfile?.companyName,
        industry: clientProfile?.industry,
        preferredBudgetRange: clientProfile?.preferredBudgetRange,
      },
    });

    const prevMem = existing.projectMemory && typeof existing.projectMemory === 'object' ? existing.projectMemory : {};
    const nextMem = turnResult.projectMemory ?? {};
    const scopeUnchanged =
      JSON.stringify(prevMem.platforms ?? []) === JSON.stringify(nextMem.platforms ?? []) &&
      JSON.stringify(prevMem.confirmedFacts ?? {}) === JSON.stringify(nextMem.confirmedFacts ?? {}) &&
      JSON.stringify(prevMem.additionalRequirements ?? []) ===
        JSON.stringify(nextMem.additionalRequirements ?? []) &&
      JSON.stringify(prevMem.excludedFeatures ?? []) === JSON.stringify(nextMem.excludedFeatures ?? []);
    const briefUnchanged =
      JSON.stringify(existing.structuredBrief ?? null) ===
      JSON.stringify(turnResult.structuredBrief ?? null);

    const isPostApprovalStatus =
      existing.status === IdeaStatus.APPROVED ||
      existing.status === IdeaStatus.READY_FOR_MATCHING;

    const preserveApproved =
      isPostApprovalStatus &&
      turnResult.responseType === 'PROJECT_BRIEF' &&
      scopeUnchanged &&
      briefUnchanged;

    const nextStatus = preserveApproved
      ? existing.status
      : turnResult.responseType === 'PROJECT_BRIEF'
        ? IdeaStatus.BRIEF_READY
        : IdeaStatus.IN_DISCOVERY;

    const approvalResetData =
      isPostApprovalStatus && !preserveApproved
        ? { approvedBrief: Prisma.DbNull, approvedAt: null }
        : {};

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "IdeaSession" WHERE id = ${existing.id} FOR UPDATE`;
      const freshSession = await tx.ideaSession.findUnique({
        where: { id: existing.id },
        select: { updatedAt: true, status: true },
      });
      if (!freshSession || freshSession.status === IdeaStatus.ARCHIVED) {
        throw Object.assign(new Error('Idea session is no longer active'), { statusCode: 409 });
      }
      if (freshSession.updatedAt.getTime() !== existing.updatedAt.getTime()) {
        throw Object.assign(
          new Error('Another message was processed concurrently; please retry.'),
          { statusCode: 409 },
        );
      }

      const userMessage = await tx.ideaMessage.create({
        data: {
          sessionId: existing.id,
          role: IdeaMessageRole.USER,
          content: latestUserMessage,
        },
      });

      const assistantMessage = await tx.ideaMessage.create({
        data: {
          sessionId: existing.id,
          role: IdeaMessageRole.ASSISTANT,
          content: turnResult.assistantReply,
          responseType: turnResult.responseType,
          questionKey: turnResult.activeQuestionKey,
          suggestedQuestions: turnResult.suggestedQuestions,
          memorySnapshot: turnResult.projectMemory,
          briefSnapshot: turnResult.structuredBrief,
        },
      });

      const session = await tx.ideaSession.update({
        where: { id: existing.id },
        data: {
          projectMemory: turnResult.projectMemory,
          structuredBrief: turnResult.structuredBrief,
          lastQuestionKey: turnResult.activeQuestionKey,
          aiProvider: turnResult.provider,
          status: nextStatus,
          ...approvalResetData,
        },
        include: {
          messages: { orderBy: { createdAt: 'asc' } },
          _count: { select: { messages: true } },
        },
      });

      return { session, userMessage, assistantMessage };
    });

    await recordAuditLog({
      actorUserId: clientUserId,
      action: 'IDEA_MESSAGE_EXCHANGED',
      entityType: 'IdeaSession',
      entityId: existing.id,
      metadata: {
        provider: turnResult.provider,
        responseType: turnResult.responseType,
        activeQuestionKey: turnResult.activeQuestionKey,
        platforms: turnResult.projectMemory.platforms,
        clarityScore: turnResult.structuredBrief.clarityScore,
      },
      req,
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/approve', async (req, res, next) => {
  try {
    const clientUserId = req.user.id;
    const existing = await prisma.ideaSession.findUnique({
      where: { id: req.params.id },
    });

    if (!existing) {
      res.status(404).json({ error: 'Idea session not found' });
      return;
    }
    if (existing.clientUserId !== clientUserId) {
      res.status(403).json({ error: 'You do not have access to this idea session' });
      return;
    }
    if (!existing.structuredBrief) {
      res.status(400).json({ error: 'No structured brief available to approve yet' });
      return;
    }
    if (existing.status === IdeaStatus.ARCHIVED) {
      res.status(409).json({ error: 'Cannot approve an archived idea session' });
      return;
    }

    const resolvedClientTargetBudget =
      existing.structuredBrief.clientTargetBudget ??
      existing.projectMemory?.confirmedFacts?.budget ??
      existing.budgetHint ??
      null;

    const approvedBriefPayload = {
      ...existing.structuredBrief,
      clientTargetBudget: resolvedClientTargetBudget,
    };

    const session = await prisma.ideaSession.update({
      where: { id: existing.id },
      data: {
        status: IdeaStatus.APPROVED,
        approvedBrief: approvedBriefPayload,
        approvedAt: new Date(),
      },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        _count: { select: { messages: true } },
      },
    });

    await recordAuditLog({
      actorUserId: clientUserId,
      action: 'IDEA_BRIEF_APPROVED',
      entityType: 'IdeaSession',
      entityId: session.id,
      metadata: { title: session.title },
      req,
    });

    res.json({ session });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const parsed = updateIdeaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const clientUserId = req.user.id;
    const existing = await prisma.ideaSession.findUnique({
      where: { id: req.params.id },
    });

    if (!existing) {
      res.status(404).json({ error: 'Idea session not found' });
      return;
    }
    if (existing.clientUserId !== clientUserId) {
      res.status(403).json({ error: 'You do not have access to this idea session' });
      return;
    }

    const session = await prisma.ideaSession.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.budgetHint !== undefined ? { budgetHint: parsed.data.budgetHint } : {}),
        ...(parsed.data.timelineHint !== undefined ? { timelineHint: parsed.data.timelineHint } : {}),
      },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        _count: { select: { messages: true } },
      },
    });

    await recordAuditLog({
      actorUserId: clientUserId,
      action: 'IDEA_SESSION_UPDATED',
      entityType: 'IdeaSession',
      entityId: session.id,
      metadata: { status: session.status, title: session.title },
      req,
    });

    res.json({ session });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const clientUserId = req.user.id;
    const existing = await prisma.ideaSession.findUnique({
      where: { id: req.params.id },
    });

    if (!existing) {
      res.status(404).json({ error: 'Idea session not found' });
      return;
    }
    if (existing.clientUserId !== clientUserId) {
      res.status(403).json({ error: 'You do not have access to this idea session' });
      return;
    }

    const linkedContractsCount = await prisma.contract.count({
      where: { ideaSessionId: existing.id },
    });
    if (linkedContractsCount > 0) {
      res.status(409).json({
        error: 'Cannot delete a project idea that already has contracts linked to it.',
      });
      return;
    }

    await prisma.ideaSession.delete({ where: { id: existing.id } });

    await recordAuditLog({
      actorUserId: clientUserId,
      action: 'IDEA_SESSION_DELETED',
      entityType: 'IdeaSession',
      entityId: existing.id,
      metadata: { title: existing.title },
      req,
    });

    res.json({ deleted: true, id: existing.id });
  } catch (err) {
    next(err);
  }
});

export default router;

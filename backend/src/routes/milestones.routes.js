import { Router } from 'express';
import { z } from 'zod';
import {
  ContractMilestoneStatus,
  ContractStatus,
  DisputeStatus,
  EscrowTransactionStatus,
  EscrowTransactionType,
  RoleType,
  SubmissionAction,
  UploadContextType,
  VerificationVerdict,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { resolveUploadedAttachments } from '../lib/attachments.js';
import { publishToUsers } from '../lib/chatEvents.js';
import { createAndBroadcastMessage } from '../lib/chatService.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { generateEscrowRefCode } from './financials.routes.js';
import { verifyMilestoneWork } from '../services/ai/verificationAgent.js';

const router = Router();

const httpUrlSchema = z
  .string()
  .trim()
  .max(600)
  .refine(
    (val) => {
      try {
        const u = new URL(val);
        return u.protocol === 'http:' || u.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'Each deliverable link must be a valid http:// or https:// URL.' },
  );

const workLogSchema = z.object({
  summary: z.string().trim().min(5, 'Work log summary must be at least 5 characters.').max(4000),
  deliverableLinks: z.array(httpUrlSchema).max(10).optional().default([]),
  attachmentIds: z.array(z.string().min(1)).max(5).optional().default([]),
  evidenceNotes: z.string().trim().max(6000).optional().default(''),
});

const submitMilestoneSchema = z.object({
  summary: z.string().trim().min(10, 'Submission summary must be at least 10 characters.').max(4000),
  deliverableLinks: z.array(httpUrlSchema).max(10).optional().default([]),
  attachmentIds: z.array(z.string().min(1)).max(5).optional().default([]),
  evidenceNotes: z.string().trim().max(6000).optional().default(''),
});

const verifyPreviewSchema = z.object({
  summary: z.string().trim().max(4000).optional().default(''),
  deliverableLinks: z.array(httpUrlSchema).max(10).optional().default([]),
  attachmentIds: z.array(z.string().min(1)).max(5).optional().default([]),
  evidenceNotes: z.string().trim().max(6000).optional().default(''),
});

const reviewMilestoneSchema = z
  .object({
    action: z.enum(['APPROVE', 'REQUEST_REVISION']),
    note: z.string().trim().max(2000).optional().default(''),
  })
  .superRefine((data, ctx) => {
    if (data.action === 'REQUEST_REVISION' && data.note.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['note'],
        message: 'Please include clear revision notes (at least 5 characters).',
      });
    }
  });

const MILESTONE_INCLUDE = {
  contract: {
    select: {
      id: true,
      contractCode: true,
      title: true,
      scopeOfWork: true,
      status: true,
      currency: true,
      totalAmount: true,
      estimatedTimeline: true,
      conversationId: true,
      clientUserId: true,
      freelancerUserId: true,
      client: { select: { id: true, fullName: true, email: true } },
      freelancer: { select: { id: true, fullName: true, email: true } },
      disputes: {
        where: {
          status: {
            in: [
              DisputeStatus.OPEN,
              DisputeStatus.UNDER_REVIEW,
              DisputeStatus.PROPOSAL_PENDING,
            ],
          },
        },
        select: { id: true, status: true, title: true },
      },
    },
  },
  submissions: {
    orderBy: { createdAt: 'desc' },
    include: {
      author: {
        select: {
          id: true,
          fullName: true,
          primaryRole: true,
        },
      },
    },
  },
};

async function lockAndAssertActiveContractTx(tx, contractId) {
  await tx.$queryRaw`SELECT id FROM "Contract" WHERE id = ${contractId} FOR UPDATE`;
  const freshContract = await tx.contract.findUnique({
    where: { id: contractId },
    select: {
      id: true,
      status: true,
      currency: true,
      clientUserId: true,
      freelancerUserId: true,
      disputes: {
        where: {
          status: {
            in: [
              DisputeStatus.OPEN,
              DisputeStatus.UNDER_REVIEW,
              DisputeStatus.PROPOSAL_PENDING,
            ],
          },
        },
        select: { id: true },
        take: 1,
      },
    },
  });

  if (!freshContract || freshContract.status !== ContractStatus.SIGNED_ACTIVE) {
    throw Object.assign(new Error('Contract is no longer active and dual-signed.'), {
      status: 409,
    });
  }
  if (freshContract.disputes.length > 0) {
    throw Object.assign(
      new Error('Milestone actions are paused while a contract dispute is active.'),
      { status: 409 },
    );
  }
  return freshContract;
}

function formatSubmission(sub) {
  return {
    id: sub.id,
    milestoneId: sub.milestoneId,
    authorUserId: sub.authorUserId,
    authorName: sub.author?.fullName ?? 'Participant',
    authorRole: sub.author?.primaryRole ?? null,
    action: sub.action,
    summary: sub.summary,
    deliverableLinks: sub.deliverableLinks ?? [],
    attachments: Array.isArray(sub.attachments) ? sub.attachments : [],
    evidenceNotes: sub.evidenceNotes ?? '',
    checklistMatched: Array.isArray(sub.checklistMatched) ? sub.checklistMatched : [],
    aiVerificationScore: sub.aiVerificationScore ?? null,
    aiVerdict: sub.aiVerdict ?? null,
    aiSummary: sub.aiSummary ?? null,
    aiStrengths: sub.aiStrengths ?? [],
    aiGaps: sub.aiGaps ?? [],
    aiProvider: sub.aiProvider ?? null,
    createdAt: sub.createdAt,
  };
}

function formatMilestone(ms, currentRole) {
  const isClient = currentRole === RoleType.CLIENT;
  return {
    id: ms.id,
    contractId: ms.contractId,
    orderIndex: ms.orderIndex,
    title: ms.title,
    description: ms.description,
    deliverables: ms.deliverables ?? [],
    acceptanceCriteria: ms.acceptanceCriteria ?? [],
    amount: ms.amount,
    estimatedDuration: ms.estimatedDuration,
    status: ms.status,
    startedAt: ms.startedAt,
    submittedAt: ms.submittedAt,
    approvedAt: ms.approvedAt,
    revisionNote: ms.revisionNote ?? null,
    latestAiScore: ms.latestAiScore ?? null,
    latestAiVerdict: ms.latestAiVerdict ?? null,
    createdAt: ms.createdAt,
    updatedAt: ms.updatedAt,
    contract: {
      id: ms.contract.id,
      contractCode: ms.contract.contractCode,
      title: ms.contract.title,
      scopeOfWork: ms.contract.scopeOfWork,
      status: ms.contract.status,
      currency: ms.contract.currency,
      totalAmount: ms.contract.totalAmount,
      estimatedTimeline: ms.contract.estimatedTimeline,
      conversationId: ms.contract.conversationId ?? null,
      clientName: ms.contract.client.fullName,
      freelancerName: ms.contract.freelancer.fullName,
      counterpartyName: isClient ? ms.contract.freelancer.fullName : ms.contract.client.fullName,
      hasActiveDispute: (ms.contract.disputes ?? []).length > 0,
      activeDisputeTitle: ms.contract.disputes?.[0]?.title ?? null,
    },
    submissions: (ms.submissions ?? []).map(formatSubmission),
  };
}

async function loadAuthorizedMilestone(milestoneId, userId, role, options = {}) {
  const ms = await prisma.contractMilestone.findUnique({
    where: { id: milestoneId },
    include: MILESTONE_INCLUDE,
  });

  if (!ms) {
    return { error: { status: 404, message: 'Milestone not found' } };
  }

  const isClient = role === RoleType.CLIENT && ms.contract.clientUserId === userId;
  const isFreelancer = role === RoleType.FREELANCER && ms.contract.freelancerUserId === userId;

  if (!isClient && !isFreelancer) {
    return { error: { status: 403, message: 'You do not have access to this milestone' } };
  }

  if (isFreelancer && ms.contract.status === ContractStatus.DRAFT) {
    return { error: { status: 403, message: 'Contract draft has not been sent yet' } };
  }

  if (options.requireNoActiveDispute && (ms.contract.disputes ?? []).length > 0) {
    return {
      error: {
        status: 409,
        message: 'Milestone actions are paused while a contract dispute is active.',
      },
    };
  }

  return { milestone: ms };
}

router.get('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const role = req.user.primaryRole;
    if (role !== RoleType.CLIENT && role !== RoleType.FREELANCER) {
      res.status(403).json({ error: 'Select a client or freelancer role first' });
      return;
    }
    const contractId = typeof req.query.contractId === 'string' ? req.query.contractId.trim() : '';
    const statusParam = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    if (
      statusParam &&
      !Object.values(ContractMilestoneStatus).includes(statusParam)
    ) {
      res.status(400).json({ error: 'Invalid milestone status filter' });
      return;
    }

    const contractWhere =
      role === RoleType.CLIENT
        ? { clientUserId: userId }
        : { freelancerUserId: userId, status: { not: ContractStatus.DRAFT } };

    const whereClause = {
      contract: {
        ...contractWhere,
        ...(contractId ? { id: contractId } : {}),
      },
      ...(statusParam ? { status: statusParam } : {}),
    };

    const rawMilestones = await prisma.contractMilestone.findMany({
      where: whereClause,
      include: MILESTONE_INCLUDE,
      orderBy: [{ contract: { updatedAt: 'desc' } }, { orderIndex: 'asc' }],
    });

    const milestones = rawMilestones.map((ms) => formatMilestone(ms, role));

    const summary = milestones.reduce(
      (acc, m) => {
        if (m.contract.status === ContractStatus.CANCELLED) {
          return acc;
        }
        acc.totalMilestones += 1;
        acc.totalValue += m.amount;
        if (m.status === ContractMilestoneStatus.APPROVED) {
          acc.approvedCount += 1;
          acc.approvedValue += m.amount;
        } else if (m.status === ContractMilestoneStatus.SUBMITTED) {
          acc.submittedCount += 1;
          acc.pendingReviewValue += m.amount;
        } else if (m.status === ContractMilestoneStatus.IN_PROGRESS) {
          acc.inProgressCount += 1;
        } else {
          acc.pendingCount += 1;
        }
        return acc;
      },
      {
        totalMilestones: 0,
        approvedCount: 0,
        submittedCount: 0,
        inProgressCount: 0,
        pendingCount: 0,
        totalValue: 0,
        approvedValue: 0,
        pendingReviewValue: 0,
      },
    );

    res.json({ milestones, summary });
  } catch (err) {
    console.error('[Milestones] GET / failed:', err);
    res.status(500).json({ error: 'Failed to load milestones' });
  }
});

router.get('/:milestoneId', requireAuth, async (req, res) => {
  try {
    const result = await loadAuthorizedMilestone(
      req.params.milestoneId,
      req.user.id,
      req.user.primaryRole,
    );
    if (result.error) {
      res.status(result.error.status).json({ error: result.error.message });
      return;
    }

    res.json({ milestone: formatMilestone(result.milestone, req.user.primaryRole) });
  } catch (err) {
    console.error('[Milestones] GET /:milestoneId failed:', err);
    res.status(500).json({ error: 'Failed to load milestone details' });
  }
});

router.post(
  '/:milestoneId/start',
  requireAuth,
  requireRole(RoleType.FREELANCER),
  async (req, res) => {
    try {
      const result = await loadAuthorizedMilestone(
        req.params.milestoneId,
        req.user.id,
        req.user.primaryRole,
        { requireNoActiveDispute: true },
      );
      if (result.error) {
        res.status(result.error.status).json({ error: result.error.message });
        return;
      }

      const ms = result.milestone;
      if (ms.contract.status !== ContractStatus.SIGNED_ACTIVE) {
        res.status(400).json({
          error: 'Milestones can only be started once the contract is dual-signed and active.',
        });
        return;
      }

      if (ms.status !== ContractMilestoneStatus.PENDING) {
        res.status(409).json({
          error: `Milestone is already ${ms.status.replace(/_/g, ' ').toLowerCase()}.`,
        });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await lockAndAssertActiveContractTx(tx, ms.contractId);

        const updated = await tx.contractMilestone.updateMany({
          where: { id: ms.id, status: ContractMilestoneStatus.PENDING },
          data: {
            status: ContractMilestoneStatus.IN_PROGRESS,
            startedAt: new Date(),
          },
        });
        if (updated.count === 0) {
          throw Object.assign(new Error('Milestone state changed concurrently'), { status: 409 });
        }

        await tx.milestoneSubmission.create({
          data: {
            milestoneId: ms.id,
            authorUserId: req.user.id,
            action: SubmissionAction.WORK_LOG,
            summary: `Started work on "${ms.title}".`,
            deliverableLinks: [],
          },
        });
      });

      const refreshed = await prisma.contractMilestone.findUnique({
        where: { id: ms.id },
        include: MILESTONE_INCLUDE,
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        action: 'milestone.started',
        entityType: 'ContractMilestone',
        entityId: ms.id,
        metadata: { contractId: ms.contractId, title: ms.title },
        req,
      });

      publishToUsers(
        [ms.contract.clientUserId, ms.contract.freelancerUserId],
        'milestone_updated',
        {
          contractId: ms.contractId,
          milestoneId: ms.id,
          status: ContractMilestoneStatus.IN_PROGRESS,
        },
      );

      res.json({ milestone: formatMilestone(refreshed, req.user.primaryRole) });
    } catch (err) {
      if (err?.status === 409) {
        res.status(409).json({ error: err.message });
        return;
      }
      console.error('[Milestones] POST /:milestoneId/start failed:', err);
      res.status(500).json({ error: 'Failed to start milestone' });
    }
  },
);

router.post(
  '/:milestoneId/logs',
  requireAuth,
  requireRole(RoleType.FREELANCER),
  async (req, res) => {
    try {
      const parsed = workLogSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid work log payload',
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const result = await loadAuthorizedMilestone(
        req.params.milestoneId,
        req.user.id,
        req.user.primaryRole,
        { requireNoActiveDispute: true },
      );
      if (result.error) {
        res.status(result.error.status).json({ error: result.error.message });
        return;
      }

      const ms = result.milestone;
      if (ms.contract.status !== ContractStatus.SIGNED_ACTIVE) {
        res.status(400).json({
          error: 'Work logs can only be added on active dual-signed contracts.',
        });
        return;
      }

      if (
        ms.status !== ContractMilestoneStatus.PENDING &&
        ms.status !== ContractMilestoneStatus.IN_PROGRESS
      ) {
        res.status(409).json({
          error: 'Work logs cannot be added while a milestone is awaiting client review or approved.',
        });
        return;
      }

      const { summary, deliverableLinks, attachmentIds, evidenceNotes } = parsed.data;
      const attachments = await resolveUploadedAttachments({
        attachmentIds,
        contextType: UploadContextType.MILESTONE,
        contextId: ms.id,
        uploaderUserId: req.user.id,
      });

      await prisma.$transaction(async (tx) => {
        await lockAndAssertActiveContractTx(tx, ms.contractId);

        const activeUpdate = await tx.contractMilestone.updateMany({
          where: {
            id: ms.id,
            status: {
              in: [ContractMilestoneStatus.PENDING, ContractMilestoneStatus.IN_PROGRESS],
            },
          },
          data: {
            status: ContractMilestoneStatus.IN_PROGRESS,
            startedAt: ms.startedAt ?? new Date(),
          },
        });
        if (activeUpdate.count === 0) {
          throw Object.assign(
            new Error('Work logs cannot be added while a milestone is awaiting client review or approved.'),
            { status: 409 },
          );
        }

        await tx.milestoneSubmission.create({
          data: {
            milestoneId: ms.id,
            authorUserId: req.user.id,
            action: SubmissionAction.WORK_LOG,
            summary,
            deliverableLinks,
            attachments: attachments.length > 0 ? attachments : undefined,
            evidenceNotes: evidenceNotes || null,
          },
        });
      });

      const refreshed = await prisma.contractMilestone.findUnique({
        where: { id: ms.id },
        include: MILESTONE_INCLUDE,
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        action: 'milestone.work_log_added',
        entityType: 'ContractMilestone',
        entityId: ms.id,
        metadata: { contractId: ms.contractId, linksCount: deliverableLinks.length },
        req,
      });

      publishToUsers(
        [ms.contract.clientUserId, ms.contract.freelancerUserId],
        'milestone_updated',
        {
          contractId: ms.contractId,
          milestoneId: ms.id,
          status: refreshed.status,
        },
      );

      res.status(201).json({ milestone: formatMilestone(refreshed, req.user.primaryRole) });
    } catch (err) {
      if (err?.status === 400 || err?.status === 409) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[Milestones] POST /:milestoneId/logs failed:', err);
      res.status(500).json({ error: 'Failed to log milestone work' });
    }
  },
);

router.post('/:milestoneId/verify-preview', requireAuth, async (req, res) => {
  try {
    const parsed = verifyPreviewSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid verification preview payload',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const result = await loadAuthorizedMilestone(
      req.params.milestoneId,
      req.user.id,
      req.user.primaryRole,
    );
    if (result.error) {
      res.status(result.error.status).json({ error: result.error.message });
      return;
    }

    const ms = result.milestone;
    const priorLogs = (ms.submissions ?? []).filter(
      (s) => s.action === SubmissionAction.WORK_LOG,
    );
    const latestSubmission = (ms.submissions ?? []).find(
      (s) => s.action === SubmissionAction.SUBMISSION,
    );

    const attachments = await resolveUploadedAttachments({
      attachmentIds: parsed.data.attachmentIds,
      contextType: UploadContextType.MILESTONE,
      contextId: ms.id,
      uploaderUserId: req.user.id,
    });

    let submissionInput = {
      summary: parsed.data.summary,
      deliverableLinks: parsed.data.deliverableLinks,
      evidenceNotes: parsed.data.evidenceNotes,
      attachments,
    };

    if (!submissionInput.summary) {
      const source = latestSubmission ?? priorLogs[0];
      if (!source) {
        res.status(400).json({
          error: 'Enter work summary notes or log deliverables before running AI verification.',
        });
        return;
      }
      submissionInput = {
        summary: source.summary,
        deliverableLinks: source.deliverableLinks ?? [],
        evidenceNotes: source.evidenceNotes ?? '',
        attachments: attachments.length > 0
          ? attachments
          : Array.isArray(source.attachments)
            ? source.attachments
            : [],
      };
    }

    const verification = await verifyMilestoneWork({
      contract: ms.contract,
      milestone: ms,
      submission: submissionInput,
      priorLogs,
    });

    res.json({ verification });
  } catch (err) {
    if (err?.statusCode) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Milestones] POST /:milestoneId/verify-preview failed:', err);
    res.status(500).json({ error: 'Failed to run AI verification check' });
  }
});

router.post(
  '/:milestoneId/submit',
  requireAuth,
  requireRole(RoleType.FREELANCER),
  async (req, res) => {
    try {
      const parsed = submitMilestoneSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid milestone submission payload',
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const result = await loadAuthorizedMilestone(
        req.params.milestoneId,
        req.user.id,
        req.user.primaryRole,
        { requireNoActiveDispute: true },
      );
      if (result.error) {
        res.status(result.error.status).json({ error: result.error.message });
        return;
      }

      const ms = result.milestone;
      if (ms.contract.status !== ContractStatus.SIGNED_ACTIVE) {
        res.status(400).json({
          error: 'Deliverables can only be submitted on active dual-signed contracts.',
        });
        return;
      }

      if (
        ms.status !== ContractMilestoneStatus.PENDING &&
        ms.status !== ContractMilestoneStatus.IN_PROGRESS
      ) {
        res.status(409).json({
          error: `Cannot submit milestone currently in ${ms.status.replace(/_/g, ' ')} state.`,
        });
        return;
      }

      const priorLogs = (ms.submissions ?? []).filter(
        (s) => s.action === SubmissionAction.WORK_LOG,
      );
      const { summary, deliverableLinks, attachmentIds, evidenceNotes } = parsed.data;
      const attachments = await resolveUploadedAttachments({
        attachmentIds,
        contextType: UploadContextType.MILESTONE,
        contextId: ms.id,
        uploaderUserId: req.user.id,
      });

      // Run AI Verification Agent before opening the DB write transaction.
      const verification = await verifyMilestoneWork({
        contract: ms.contract,
        milestone: ms,
        submission: { summary, deliverableLinks, evidenceNotes, attachments },
        priorLogs,
      });

      const verdictEnum =
        VerificationVerdict[verification.verdict] ?? VerificationVerdict.NEEDS_REVISION;

      await prisma.$transaction(async (tx) => {
        await lockAndAssertActiveContractTx(tx, ms.contractId);

        const updated = await tx.contractMilestone.updateMany({
          where: {
            id: ms.id,
            status: {
              in: [ContractMilestoneStatus.PENDING, ContractMilestoneStatus.IN_PROGRESS],
            },
          },
          data: {
            status: ContractMilestoneStatus.SUBMITTED,
            startedAt: ms.startedAt ?? new Date(),
            submittedAt: new Date(),
            revisionNote: null,
            latestAiScore: verification.score,
            latestAiVerdict: verdictEnum,
          },
        });

        if (updated.count === 0) {
          throw Object.assign(new Error('Milestone was already submitted or modified'), {
            status: 409,
          });
        }

        await tx.milestoneSubmission.create({
          data: {
            milestoneId: ms.id,
            authorUserId: req.user.id,
            action: SubmissionAction.SUBMISSION,
            summary,
            deliverableLinks,
            attachments: attachments.length > 0 ? attachments : undefined,
            evidenceNotes: evidenceNotes || null,
            checklistMatched: verification.checklist,
            aiVerificationScore: verification.score,
            aiVerdict: verdictEnum,
            aiSummary: verification.summary,
            aiStrengths: verification.strengths,
            aiGaps: verification.gaps,
            aiProvider: verification.aiProvider,
          },
        });
      });

      const refreshed = await prisma.contractMilestone.findUnique({
        where: { id: ms.id },
        include: MILESTONE_INCLUDE,
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        action: 'milestone.submitted',
        entityType: 'ContractMilestone',
        entityId: ms.id,
        metadata: {
          contractId: ms.contractId,
          aiScore: verification.score,
          aiVerdict: verdictEnum,
        },
        req,
      });

      if (ms.contract.conversationId) {
        await createAndBroadcastMessage({
          conversationId: ms.contract.conversationId,
          senderUserId: req.user.id,
          content: `[Milestone Submitted] "${ms.title}" (${ms.contract.contractCode}) was submitted for review — VerifyLog AI score: ${verification.score}% (${verdictEnum.replace(/_/g, ' ')}).`,
        }).catch(() => {});
      }

      publishToUsers(
        [ms.contract.clientUserId, ms.contract.freelancerUserId],
        'milestone_updated',
        {
          contractId: ms.contractId,
          milestoneId: ms.id,
          status: ContractMilestoneStatus.SUBMITTED,
        },
      );

      res.status(201).json({
        milestone: formatMilestone(refreshed, req.user.primaryRole),
        verification,
      });
    } catch (err) {
      if (err?.status === 400 || err?.status === 409) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[Milestones] POST /:milestoneId/submit failed:', err);
      res.status(500).json({ error: 'Failed to submit milestone deliverables' });
    }
  },
);

router.post(
  '/:milestoneId/review',
  requireAuth,
  requireRole(RoleType.CLIENT),
  async (req, res) => {
    try {
      const parsed = reviewMilestoneSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid review payload',
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const result = await loadAuthorizedMilestone(
        req.params.milestoneId,
        req.user.id,
        req.user.primaryRole,
        { requireNoActiveDispute: true },
      );
      if (result.error) {
        res.status(result.error.status).json({ error: result.error.message });
        return;
      }

      const ms = result.milestone;
      if (ms.contract.status !== ContractStatus.SIGNED_ACTIVE) {
        res.status(400).json({
          error: 'Only milestones on active dual-signed contracts can be reviewed.',
        });
        return;
      }

      if (ms.status !== ContractMilestoneStatus.SUBMITTED) {
        res.status(409).json({
          error: 'Only submitted milestones awaiting review can be approved or sent back for revision.',
        });
        return;
      }

      const { action, note } = parsed.data;
      let contractCompleted = false;

      await prisma.$transaction(async (tx) => {
        await lockAndAssertActiveContractTx(tx, ms.contractId);

        if (action === 'APPROVE') {
          const updated = await tx.contractMilestone.updateMany({
            where: { id: ms.id, status: ContractMilestoneStatus.SUBMITTED },
            data: {
              status: ContractMilestoneStatus.APPROVED,
              approvedAt: new Date(),
              revisionNote: null,
            },
          });
          if (updated.count === 0) {
            throw Object.assign(new Error('Milestone was already reviewed'), { status: 409 });
          }

          await tx.milestoneSubmission.create({
            data: {
              milestoneId: ms.id,
              authorUserId: req.user.id,
              action: SubmissionAction.CLIENT_APPROVED,
              summary: note || `Client approved milestone "${ms.title}" and authorized payout release.`,
              deliverableLinks: [],
            },
          });

          const existingPayout = await tx.escrowTransaction.findUnique({
            where: { milestoneId: ms.id },
          });
          if (!existingPayout) {
            await tx.escrowTransaction.create({
              data: {
                referenceCode: generateEscrowRefCode(),
                contractId: ms.contractId,
                milestoneId: ms.id,
                clientUserId: ms.contract.clientUserId,
                freelancerUserId: ms.contract.freelancerUserId,
                type: EscrowTransactionType.MILESTONE_RELEASED,
                status: EscrowTransactionStatus.RELEASED,
                amount: ms.amount,
                currency: ms.contract.currency,
                note: `Milestone ${ms.orderIndex} payout released upon approval: "${ms.title}".`,
              },
            });
          }

          const remainingCount = await tx.contractMilestone.count({
            where: {
              contractId: ms.contractId,
              status: { not: ContractMilestoneStatus.APPROVED },
            },
          });

          await tx.contract.update({
            where: { id: ms.contractId },
            data: {
              escrowReleasedAmount: { increment: existingPayout ? 0 : ms.amount },
              ...(remainingCount === 0 ? { status: ContractStatus.COMPLETED } : {}),
            },
          });

          if (remainingCount === 0) {
            contractCompleted = true;
            const completedProjectsCount = await tx.contract.count({
              where: {
                freelancerUserId: ms.contract.freelancerUserId,
                status: ContractStatus.COMPLETED,
              },
            });
            await tx.freelancerProfile.updateMany({
              where: { userId: ms.contract.freelancerUserId },
              data: { completedProjectsCount },
            });
          }
        } else {
          const updated = await tx.contractMilestone.updateMany({
            where: { id: ms.id, status: ContractMilestoneStatus.SUBMITTED },
            data: {
              status: ContractMilestoneStatus.IN_PROGRESS,
              revisionNote: note,
            },
          });
          if (updated.count === 0) {
            throw Object.assign(new Error('Milestone was already reviewed'), { status: 409 });
          }

          await tx.milestoneSubmission.create({
            data: {
              milestoneId: ms.id,
              authorUserId: req.user.id,
              action: SubmissionAction.CLIENT_REVISION_REQUESTED,
              summary: note,
              deliverableLinks: [],
            },
          });
        }
      });

      const refreshed = await prisma.contractMilestone.findUnique({
        where: { id: ms.id },
        include: MILESTONE_INCLUDE,
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        action: action === 'APPROVE' ? 'milestone.approved' : 'milestone.revision_requested',
        entityType: 'ContractMilestone',
        entityId: ms.id,
        metadata: {
          contractId: ms.contractId,
          contractCompleted,
          note: note || undefined,
        },
        req,
      });

      if (ms.contract.conversationId) {
        const msgText =
          action === 'APPROVE'
            ? contractCompleted
              ? `[Contract Completed] Client approved final milestone "${ms.title}". All milestones on ${ms.contract.contractCode} are now complete!`
              : `[Milestone Approved] Client approved "${ms.title}" (${ms.contract.contractCode}).`
            : `[Revision Requested] Client requested changes on "${ms.title}": ${note}`;

        await createAndBroadcastMessage({
          conversationId: ms.contract.conversationId,
          senderUserId: req.user.id,
          content: msgText,
        }).catch(() => {});
      }

      publishToUsers(
        [ms.contract.clientUserId, ms.contract.freelancerUserId],
        'milestone_updated',
        {
          contractId: ms.contractId,
          milestoneId: ms.id,
          status: refreshed.status,
          contractCompleted,
        },
      );

      if (action === 'APPROVE') {
        publishToUsers(
          [ms.contract.clientUserId, ms.contract.freelancerUserId],
          'escrow_updated',
          {
            contractId: ms.contractId,
            milestoneId: ms.id,
            typeName: EscrowTransactionType.MILESTONE_RELEASED,
            amount: ms.amount,
          },
        );
      }

      if (contractCompleted) {
        publishToUsers(
          [ms.contract.clientUserId, ms.contract.freelancerUserId],
          'contract_updated',
          {
            contractId: ms.contractId,
            status: ContractStatus.COMPLETED,
          },
        );
      }

      res.json({
        milestone: formatMilestone(refreshed, req.user.primaryRole),
        contractCompleted,
      });
    } catch (err) {
      if (err?.status === 409) {
        res.status(409).json({ error: err.message });
        return;
      }
      console.error('[Milestones] POST /:milestoneId/review failed:', err);
      res.status(500).json({ error: 'Failed to review milestone' });
    }
  },
);

export default router;

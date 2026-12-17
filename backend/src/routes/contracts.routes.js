import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  ContractMilestoneStatus,
  ContractMessageRole,
  ContractStatus,
  DisputeStatus,
  EscrowTransactionStatus,
  EscrowTransactionType,
  MatchStatus,
  RoleType,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { buildDefaultFreelancerAvatarUrl } from '../lib/avatar.js';
import { publishToUsers } from '../lib/chatEvents.js';
import { createAndBroadcastMessage } from '../lib/chatService.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { buildContractPdfBuffer } from '../lib/pdfGenerator.js';
import {
  generateInitialContractDraft,
  rebalanceMilestones,
  refineContractWithAI,
  validateAndNormalizeContractDraft,
} from '../services/ai/contractAgent.js';
import { generateEscrowRefCode } from './financials.routes.js';

const router = Router();

const generateContractSchema = z.object({
  matchId: z.string().min(1, 'matchId is required'),
  customInstructions: z.string().trim().max(1500).optional(),
  regenerate: z.boolean().optional(),
});

const generateTeamContractsSchema = z.object({
  ideaSessionId: z.string().min(1, 'ideaSessionId is required'),
  customInstructions: z.string().trim().max(1500).optional(),
});

const aiMessageSchema = z.object({
  message: z.string().trim().min(2, 'Message cannot be empty').max(2500),
});

const updateContractSchema = z.object({
  title: z.string().trim().min(3).max(180).optional(),
  summary: z.string().trim().min(10).max(2000).optional(),
  scopeOfWork: z.string().trim().min(10).max(4000).optional(),
  deliverables: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
  totalAmount: z.number().int().min(100).max(5000000).optional(),
  currency: z.string().trim().min(3).max(6).optional(),
  paymentStructure: z.string().trim().min(3).max(500).optional(),
  estimatedTimeline: z.string().trim().min(2).max(120).optional(),
  revisionPolicy: z.string().trim().min(5).max(1500).optional(),
  ipOwnershipClause: z.string().trim().min(10).max(2500).optional(),
  confidentialityClause: z.string().trim().min(10).max(2500).optional(),
  terminationClause: z.string().trim().min(10).max(2500).optional(),
  customClauses: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(140),
        body: z.string().trim().min(5).max(2000),
      }),
    )
    .max(10)
    .optional(),
  milestones: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(160),
        description: z.string().trim().min(2).max(1000),
        deliverables: z.array(z.string().trim().min(1).max(300)).max(12).default([]),
        acceptanceCriteria: z.array(z.string().trim().min(1).max(300)).max(12).default([]),
        amount: z.number().int().min(1),
        estimatedDuration: z.string().trim().min(2).max(80),
      }),
    )
    .min(1)
    .max(8)
    .optional(),
});

const requestChangesSchema = z.object({
  note: z.string().trim().min(5, 'Please explain what changes are needed').max(2000),
});

const signContractSchema = z.object({
  signatureName: z.string().trim().min(2, 'Signature name is required').max(120),
});

const cancelContractSchema = z.object({
  reason: z.string().trim().min(5, 'Cancellation reason must be at least 5 characters').max(500),
});

function generateContractCode() {
  const randomToken = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `VL-CTR-${randomToken}`;
}

const CONTRACT_INCLUDE = {
  ideaSession: {
    select: {
      id: true,
      title: true,
      category: true,
      hiringMode: true,
    },
  },
  freelancerMatch: {
    select: {
      id: true,
      roleTitle: true,
      teamRole: {
        select: {
          id: true,
          title: true,
          budgetSharePct: true,
          allocatedBudget: true,
        },
      },
    },
  },
  milestones: {
    orderBy: { orderIndex: 'asc' },
  },
  messages: {
    orderBy: { createdAt: 'asc' },
    include: {
      sender: { select: { id: true, fullName: true } },
    },
  },
  disputes: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      status: true,
      reason: true,
      title: true,
      createdAt: true,
    },
  },
  client: {
    select: {
      id: true,
      fullName: true,
      email: true,
      clientProfile: {
        select: {
          companyName: true,
          clientType: true,
          country: true,
          industry: true,
        },
      },
    },
  },
  freelancer: {
    select: {
      id: true,
      fullName: true,
      email: true,
      freelancerProfile: {
        select: {
          headline: true,
          hourlyRateMin: true,
          hourlyRateMax: true,
          currency: true,
          avatarUrl: true,
          location: true,
          skills: true,
        },
      },
    },
  },
};

function formatContract(contract, viewerUserId) {
  const isClient = contract.clientUserId === viewerUserId;
  const editableByClient =
    isClient &&
    (contract.status === ContractStatus.DRAFT ||
      contract.status === ContractStatus.CHANGES_REQUESTED);

  const canClientSign =
    isClient &&
    !contract.clientSignedAt &&
    (contract.status === ContractStatus.DRAFT ||
      contract.status === ContractStatus.SENT_FOR_REVIEW ||
      contract.status === ContractStatus.CHANGES_REQUESTED);

  const canFreelancerSign =
    !isClient &&
    !contract.freelancerSignedAt &&
    contract.status === ContractStatus.SENT_FOR_REVIEW;

  const activeDispute = (contract.disputes ?? []).find((d) =>
    [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW, DisputeStatus.PROPOSAL_PENDING].includes(
      d.status,
    ),
  );
  const hasReleasedEscrow = Number(contract.escrowReleasedAmount || 0) > 0;
  const hasApprovedMilestone = (contract.milestones ?? []).some(
    (m) => m.status === ContractMilestoneStatus.APPROVED,
  );
  const canCancelPrePayout =
    !activeDispute &&
    !hasReleasedEscrow &&
    !hasApprovedMilestone &&
    (contract.status === ContractStatus.DRAFT
      ? isClient
      : [
          ContractStatus.SENT_FOR_REVIEW,
          ContractStatus.CHANGES_REQUESTED,
          ContractStatus.SIGNED_ACTIVE,
        ].includes(contract.status));

  return {
    id: contract.id,
    contractCode: contract.contractCode,
    ideaSessionId: contract.ideaSessionId,
    freelancerMatchId: contract.freelancerMatchId,
    conversationId: contract.conversationId,
    clientUserId: contract.clientUserId,
    freelancerUserId: contract.freelancerUserId,
    title: contract.title,
    summary: contract.summary,
    scopeOfWork: contract.scopeOfWork,
    deliverables: contract.deliverables ?? [],
    totalAmount: contract.totalAmount,
    currency: contract.currency,
    paymentStructure: contract.paymentStructure,
    estimatedTimeline: contract.estimatedTimeline,
    revisionPolicy: contract.revisionPolicy,
    ipOwnershipClause: contract.ipOwnershipClause,
    confidentialityClause: contract.confidentialityClause,
    terminationClause: contract.terminationClause,
    customClauses: Array.isArray(contract.customClauses) ? contract.customClauses : [],
    status: contract.status,
    version: contract.version,
    aiProvider: contract.aiProvider,
    clientSignedAt: contract.clientSignedAt,
    freelancerSignedAt: contract.freelancerSignedAt,
    clientSignatureName: contract.clientSignatureName,
    freelancerSignatureName: contract.freelancerSignatureName,
    changeRequestNote: contract.changeRequestNote,
    sentAt: contract.sentAt,
    escrowFundedAmount: contract.escrowFundedAmount ?? 0,
    escrowReleasedAmount: contract.escrowReleasedAmount ?? 0,
    escrowRefundedAmount: contract.escrowRefundedAmount ?? 0,
    escrowFundedAt: contract.escrowFundedAt ?? null,
    cancelledAt: contract.cancelledAt ?? null,
    cancellationReason: contract.cancellationReason ?? null,
    activeDispute: activeDispute ?? null,
    createdAt: contract.createdAt,
    updatedAt: contract.updatedAt,
    permissions: {
      viewerRole: isClient ? RoleType.CLIENT : RoleType.FREELANCER,
      canEdit: editableByClient,
      canSend: editableByClient,
      canSign: isClient ? canClientSign : canFreelancerSign,
      canRequestChanges: !isClient && contract.status === ContractStatus.SENT_FOR_REVIEW,
      canCancel: canCancelPrePayout,
      canDispute: contract.status === ContractStatus.SIGNED_ACTIVE && !activeDispute,
    },
    project: {
      id: contract.ideaSession?.id ?? contract.ideaSessionId,
      title: contract.ideaSession?.title ?? contract.title,
      category: contract.ideaSession?.category ?? null,
      hiringMode: contract.ideaSession?.hiringMode ?? 'SINGLE',
    },
    roleTitle:
      contract.freelancerMatch?.teamRole?.title ??
      contract.freelancerMatch?.roleTitle ??
      null,
    teamRole: contract.freelancerMatch?.teamRole ?? null,
    client: {
      id: contract.client.id,
      fullName: contract.client.fullName,
      companyName: contract.client.clientProfile?.companyName ?? null,
      clientType: contract.client.clientProfile?.clientType ?? null,
      country: contract.client.clientProfile?.country ?? null,
      industry: contract.client.clientProfile?.industry ?? null,
    },
    freelancer: {
      id: contract.freelancer.id,
      fullName: contract.freelancer.fullName,
      headline: contract.freelancer.freelancerProfile?.headline ?? 'VerifiedLog Freelancer',
      avatarUrl:
        contract.freelancer.freelancerProfile?.avatarUrl ||
        buildDefaultFreelancerAvatarUrl(contract.freelancer.id),
      location: contract.freelancer.freelancerProfile?.location ?? null,
      hourlyRateMin: contract.freelancer.freelancerProfile?.hourlyRateMin ?? null,
      hourlyRateMax: contract.freelancer.freelancerProfile?.hourlyRateMax ?? null,
      currency: contract.freelancer.freelancerProfile?.currency ?? 'USD',
    },
    milestones: (contract.milestones ?? []).map((m) => ({
      id: m.id,
      orderIndex: m.orderIndex,
      title: m.title,
      description: m.description,
      deliverables: m.deliverables ?? [],
      acceptanceCriteria: m.acceptanceCriteria ?? [],
      amount: m.amount,
      estimatedDuration: m.estimatedDuration,
      status: m.status,
    })),
    messages: (contract.messages ?? []).map((msg) => ({
      id: msg.id,
      contractId: msg.contractId,
      senderUserId: msg.senderUserId,
      senderName: msg.sender?.fullName ?? null,
      senderRole: msg.senderRole,
      role: msg.role,
      content: msg.content,
      contractSnapshot: msg.contractSnapshot ?? null,
      createdAt: msg.createdAt,
    })),
  };
}

async function notifyProjectChatSafely(conversationId, senderUserId, content) {
  if (!conversationId) return;
  try {
    await createAndBroadcastMessage({
      conversationId,
      senderUserId,
      content,
    });
  } catch (err) {
    console.warn('[Contracts] Skipped chat notice broadcast:', err?.message || err);
  }
}

router.use(requireAuth);

/**
 * Client endpoint: lists ACCEPTED freelancer matches eligible for AI contract generation.
 */
router.get('/eligible-matches', requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const matches = await prisma.freelancerMatch.findMany({
      where: {
        status: MatchStatus.ACCEPTED,
        ideaSession: { clientUserId: req.user.id },
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        ideaSession: {
          select: {
            id: true,
            title: true,
            hiringMode: true,
            budgetHint: true,
            timelineHint: true,
            approvedBrief: true,
            structuredBrief: true,
          },
        },
        freelancerUser: {
          select: { id: true, fullName: true },
        },
        teamRole: {
          select: {
            id: true,
            title: true,
            budgetSharePct: true,
            allocatedBudget: true,
          },
        },
        freelancerProfile: {
          select: {
            headline: true,
            hourlyRateMin: true,
            hourlyRateMax: true,
            currency: true,
            avatarUrl: true,
          },
        },
        conversation: { select: { id: true } },
        contract: { select: { id: true, status: true, contractCode: true } },
      },
    });

    res.json({
      matches: matches.map((m) => {
        const brief = m.ideaSession.approvedBrief ?? m.ideaSession.structuredBrief ?? {};
        return {
          matchId: m.id,
          ideaSessionId: m.ideaSession.id,
          projectTitle: brief.projectTitle ?? m.ideaSession.title,
          hiringMode: m.ideaSession.hiringMode ?? 'SINGLE',
          teamRoleId: m.teamRoleId ?? null,
          clientTargetBudget: brief.clientTargetBudget ?? m.ideaSession.budgetHint ?? null,
          estimatedBudgetRange: brief.estimatedBudgetRange ?? null,
          estimatedTimeline: brief.estimatedTimeline ?? m.ideaSession.timelineHint ?? null,
          roleTitle: m.teamRole?.title ?? m.roleTitle ?? null,
          allocatedBudget: m.teamRole?.allocatedBudget ?? null,
          budgetSharePct: m.teamRole?.budgetSharePct ?? null,
          conversationId: m.conversation?.id ?? null,
          freelancer: {
            id: m.freelancerUser.id,
            fullName: m.freelancerUser.fullName,
            headline: m.freelancerProfile?.headline ?? 'VerifiedLog Freelancer',
            avatarUrl:
              m.freelancerProfile?.avatarUrl ||
              buildDefaultFreelancerAvatarUrl(m.freelancerUser.id),
            hourlyRateMin: m.freelancerProfile?.hourlyRateMin ?? null,
            hourlyRateMax: m.freelancerProfile?.hourlyRateMax ?? null,
            currency: m.freelancerProfile?.currency ?? 'USD',
          },
          existingContract: m.contract
            ? {
                id: m.contract.id,
                contractCode: m.contract.contractCode,
                status: m.contract.status,
              }
            : null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Lists all contracts visible to the authenticated client or freelancer.
 */
router.get('/', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const isClient = req.user.primaryRole === RoleType.CLIENT;

    const contracts = await prisma.contract.findMany({
      where: isClient
        ? { clientUserId: userId }
        : {
            freelancerUserId: userId,
            status: { not: ContractStatus.DRAFT },
          },
      orderBy: { updatedAt: 'desc' },
      include: CONTRACT_INCLUDE,
    });

    res.json({
      contracts: contracts.map((c) => formatContract(c, userId)),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Returns full contract details including milestones and AI contract agent conversation.
 */
router.get('/:contractId', async (req, res, next) => {
  try {
    const contract = await prisma.contract.findUnique({
      where: { id: req.params.contractId },
      include: CONTRACT_INCLUDE,
    });

    if (!contract) {
      res.status(404).json({ error: 'Contract not found' });
      return;
    }

    const isClient = contract.clientUserId === req.user.id;
    const isFreelancer = contract.freelancerUserId === req.user.id;
    if (!isClient && !isFreelancer) {
      res.status(403).json({ error: 'You do not have access to this contract' });
      return;
    }
    if (isFreelancer && contract.status === ContractStatus.DRAFT) {
      res.status(403).json({ error: 'This contract draft has not been sent by the client yet' });
      return;
    }

    res.json({ contract: formatContract(contract, req.user.id) });
  } catch (err) {
    next(err);
  }
});

router.get('/:contractId/pdf', async (req, res, next) => {
  try {
    const contract = await prisma.contract.findUnique({
      where: { id: req.params.contractId },
      include: CONTRACT_INCLUDE,
    });
    if (!contract) {
      res.status(404).json({ error: 'Contract not found' });
      return;
    }

    const isClient = contract.clientUserId === req.user.id;
    const isFreelancer = contract.freelancerUserId === req.user.id;
    if (!isClient && !isFreelancer) {
      res.status(403).json({ error: 'You do not have access to this contract' });
      return;
    }
    if (isFreelancer && contract.status === ContractStatus.DRAFT) {
      res.status(403).json({ error: 'This contract draft has not been sent by the client yet' });
      return;
    }

    const pdfBuffer = await buildContractPdfBuffer(contract);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="verifylog-contract-${contract.contractCode}.pdf"`,
    );
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
});

/**
 * Shared helper: drafts or regenerates a milestone-backed contract from an accepted FreelancerMatch.
 */
async function upsertContractFromMatch({
  match,
  clientUserId,
  customInstructions = '',
  allowRegenerate = false,
  req,
}) {
  const proposal =
    match.proposedRate != null || match.proposedTimeline || match.proposalNote
      ? {
          proposedRate: match.proposedRate ?? null,
          proposalType: match.proposalType ?? 'FIXED',
          proposedTimeline: match.proposedTimeline ?? null,
          proposalNote: match.proposalNote ?? null,
        }
      : null;

  const aiResult = await generateInitialContractDraft({
    ideaSession: match.ideaSession,
    match,
    clientUser: match.ideaSession.client,
    freelancerUser: match.freelancerUser,
    freelancerProfile: match.freelancerProfile,
    chatMessages: match.conversation?.messages ?? [],
    customInstructions,
    proposal,
  });

  const { draft, assistantReply, suggestedPrompts, aiProvider } = aiResult;

  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "FreelancerMatch" WHERE id = ${match.id} FOR UPDATE`;

    const freshMatch = await tx.freelancerMatch.findUnique({
      where: { id: match.id },
      select: {
        id: true,
        status: true,
        freelancerUserId: true,
        contract: {
          include: CONTRACT_INCLUDE,
        },
      },
    });

    if (!freshMatch || freshMatch.status !== MatchStatus.ACCEPTED) {
      throw Object.assign(
        new Error('Contracts can only be generated after the freelancer accepts the invitation'),
        { statusCode: 400 },
      );
    }

    if (freshMatch.contract) {
      if (!allowRegenerate) {
        return { saved: freshMatch.contract, wasRegenerated: false, alreadyExists: true };
      }
      if (
        freshMatch.contract.status !== ContractStatus.DRAFT &&
        freshMatch.contract.status !== ContractStatus.CHANGES_REQUESTED
      ) {
        throw Object.assign(
          new Error('Cannot regenerate a contract that is already sent or signed'),
          { statusCode: 409 },
        );
      }

      await tx.contractMilestone.deleteMany({ where: { contractId: freshMatch.contract.id } });
      const saved = await tx.contract.update({
        where: { id: freshMatch.contract.id },
        data: {
          title: draft.title,
          summary: draft.summary,
          scopeOfWork: draft.scopeOfWork,
          deliverables: draft.deliverables,
          totalAmount: draft.totalAmount,
          currency: draft.currency,
          paymentStructure: draft.paymentStructure,
          estimatedTimeline: draft.estimatedTimeline,
          revisionPolicy: draft.revisionPolicy,
          ipOwnershipClause: draft.ipOwnershipClause,
          confidentialityClause: draft.confidentialityClause,
          terminationClause: draft.terminationClause,
          customClauses: draft.customClauses,
          aiProvider,
          version: { increment: 1 },
          clientSignedAt: null,
          clientSignatureName: null,
          freelancerSignedAt: null,
          freelancerSignatureName: null,
          milestones: {
            create: draft.milestones.map((m, idx) => ({
              orderIndex: idx + 1,
              title: m.title,
              description: m.description,
              deliverables: m.deliverables,
              acceptanceCriteria: m.acceptanceCriteria,
              amount: m.amount,
              estimatedDuration: m.estimatedDuration,
            })),
          },
          messages: {
            create: {
              role: ContractMessageRole.ASSISTANT,
              content: assistantReply,
              contractSnapshot: {
                version: freshMatch.contract.version + 1,
                suggestedPrompts,
              },
            },
          },
        },
        include: CONTRACT_INCLUDE,
      });
      return { saved, wasRegenerated: true, alreadyExists: false };
    }

    const saved = await tx.contract.create({
      data: {
        contractCode: generateContractCode(),
        ideaSessionId: match.ideaSession.id,
        freelancerMatchId: match.id,
        conversationId: match.conversation?.id ?? null,
        clientUserId,
        freelancerUserId: match.freelancerUserId,
        title: draft.title,
        summary: draft.summary,
        scopeOfWork: draft.scopeOfWork,
        deliverables: draft.deliverables,
        totalAmount: draft.totalAmount,
        currency: draft.currency,
        paymentStructure: draft.paymentStructure,
        estimatedTimeline: draft.estimatedTimeline,
        revisionPolicy: draft.revisionPolicy,
        ipOwnershipClause: draft.ipOwnershipClause,
        confidentialityClause: draft.confidentialityClause,
        terminationClause: draft.terminationClause,
        customClauses: draft.customClauses,
        aiProvider,
        milestones: {
          create: draft.milestones.map((m, idx) => ({
            orderIndex: idx + 1,
            title: m.title,
            description: m.description,
            deliverables: m.deliverables,
            acceptanceCriteria: m.acceptanceCriteria,
            amount: m.amount,
            estimatedDuration: m.estimatedDuration,
          })),
        },
        messages: {
          create: {
            role: ContractMessageRole.ASSISTANT,
            content: assistantReply,
            contractSnapshot: {
              version: 1,
              suggestedPrompts,
            },
          },
        },
      },
      include: CONTRACT_INCLUDE,
    });
    return { saved, wasRegenerated: false, alreadyExists: false };
  });

  if (!outcome.alreadyExists) {
    await recordAuditLog({
      actorUserId: clientUserId,
      action: outcome.wasRegenerated ? 'CONTRACT_AI_REGENERATED' : 'CONTRACT_AI_GENERATED',
      entityType: 'Contract',
      entityId: outcome.saved.id,
      metadata: {
        contractCode: outcome.saved.contractCode,
        totalAmount: outcome.saved.totalAmount,
        milestoneCount: outcome.saved.milestones.length,
        aiProvider,
      },
      req,
    });
  }

  return outcome;
}

/**
 * Client endpoint: generates (or loads/regenerates) an AI-drafted contract from an ACCEPTED match.
 */
router.post('/generate', requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const parsed = generateContractSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid contract generation request',
      });
      return;
    }

    const { matchId, customInstructions, regenerate } = parsed.data;
    const match = await prisma.freelancerMatch.findUnique({
      where: { id: matchId },
      include: {
        ideaSession: {
          include: {
            client: {
              include: { clientProfile: true },
            },
          },
        },
        freelancerUser: true,
        freelancerProfile: true,
        teamRole: true,
        conversation: {
          include: {
            messages: {
              orderBy: { createdAt: 'asc' },
              take: 25,
              include: { sender: { select: { id: true, fullName: true } } },
            },
          },
        },
        contract: {
          include: CONTRACT_INCLUDE,
        },
      },
    });

    if (!match) {
      res.status(404).json({ error: 'Matched freelancer engagement not found' });
      return;
    }
    if (match.ideaSession.clientUserId !== req.user.id) {
      res.status(403).json({ error: 'You do not own this project' });
      return;
    }
    if (match.status !== MatchStatus.ACCEPTED) {
      res.status(400).json({
        error: 'Contracts can only be generated after the freelancer accepts the invitation',
      });
      return;
    }

    if (match.contract && !regenerate) {
      res.json({
        contract: formatContract(match.contract, req.user.id),
        alreadyExists: true,
      });
      return;
    }

    if (
      match.contract &&
      regenerate &&
      match.contract.status !== ContractStatus.DRAFT &&
      match.contract.status !== ContractStatus.CHANGES_REQUESTED
    ) {
      res.status(400).json({
        error: 'Cannot regenerate a contract that is already sent or signed',
      });
      return;
    }

    const { saved, wasRegenerated, alreadyExists } = await upsertContractFromMatch({
      match,
      clientUserId: req.user.id,
      customInstructions: customInstructions ?? '',
      allowRegenerate: Boolean(regenerate),
      req,
    });

    res.status(alreadyExists || wasRegenerated ? 200 : 201).json({
      contract: formatContract(saved, req.user.id),
      alreadyExists,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Client endpoint: batch-drafts AI contracts for all accepted team members on a project who lack one.
 */
router.post('/generate-team', requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const parsed = generateTeamContractsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid team contract request',
      });
      return;
    }

    const { ideaSessionId, customInstructions } = parsed.data;
    const session = await prisma.ideaSession.findUnique({
      where: { id: ideaSessionId },
      select: { id: true, clientUserId: true },
    });
    if (!session) {
      res.status(404).json({ error: 'Project brief not found' });
      return;
    }
    if (session.clientUserId !== req.user.id) {
      res.status(403).json({ error: 'You do not own this project' });
      return;
    }

    const acceptedMatches = await prisma.freelancerMatch.findMany({
      where: {
        ideaSessionId,
        status: MatchStatus.ACCEPTED,
        contract: { is: null },
      },
      include: {
        ideaSession: {
          include: {
            client: {
              include: { clientProfile: true },
            },
          },
        },
        freelancerUser: true,
        freelancerProfile: true,
        teamRole: true,
        conversation: {
          include: {
            messages: {
              orderBy: { createdAt: 'asc' },
              take: 25,
              include: { sender: { select: { id: true, fullName: true } } },
            },
          },
        },
      },
    });

    if (acceptedMatches.length === 0) {
      res.status(400).json({
        error: 'No accepted team members without contracts were found for this project.',
      });
      return;
    }

    const settled = await Promise.allSettled(
      acceptedMatches.map((match) =>
        upsertContractFromMatch({
          match,
          clientUserId: req.user.id,
          customInstructions: customInstructions ?? '',
          allowRegenerate: false,
          req,
        }),
      ),
    );

    const created = [];
    const errors = [];
    settled.forEach((outcome, index) => {
      const m = acceptedMatches[index];
      if (outcome.status === 'fulfilled') {
        if (!outcome.value.alreadyExists) {
          created.push(formatContract(outcome.value.saved, req.user.id));
        }
      } else {
        errors.push({
          matchId: m.id,
          freelancerName: m.freelancerUser?.fullName ?? 'Freelancer',
          error: outcome.reason?.message ?? 'Failed to draft contract',
        });
      }
    });

    if (created.length === 0 && errors.length > 0) {
      res.status(502).json({
        error: errors[0].error || 'Failed to generate team contracts',
        errors,
      });
      return;
    }

    res.status(201).json({
      createdCount: created.length,
      contracts: created,
      ...(errors.length > 0 ? { partialErrors: errors } : {}),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Interactive AI Contract Agent chat for drafting revisions (client) or clause analysis (both parties).
 */
router.post('/:contractId/ai-message', async (req, res, next) => {
  try {
    const parsed = aiMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid message',
      });
      return;
    }

    const contract = await prisma.contract.findUnique({
      where: { id: req.params.contractId },
      include: CONTRACT_INCLUDE,
    });

    if (!contract) {
      res.status(404).json({ error: 'Contract not found' });
      return;
    }

    const isClient = contract.clientUserId === req.user.id;
    const isFreelancer = contract.freelancerUserId === req.user.id;
    if (!isClient && !isFreelancer) {
      res.status(403).json({ error: 'You do not have access to this contract' });
      return;
    }
    if (isFreelancer && contract.status === ContractStatus.DRAFT) {
      res.status(403).json({ error: 'Contract draft has not been sent yet' });
      return;
    }

    const canMutate =
      isClient &&
      (contract.status === ContractStatus.DRAFT ||
        contract.status === ContractStatus.CHANGES_REQUESTED);

    const userRole = isClient ? RoleType.CLIENT : RoleType.FREELANCER;

    const aiResult = await refineContractWithAI({
      contract,
      userRole,
      canMutate,
      history: contract.messages,
      message: parsed.data.message,
    });

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Contract" WHERE id = ${contract.id} FOR UPDATE`;
      const freshContract = await tx.contract.findUnique({
        where: { id: contract.id },
        select: { id: true, status: true, version: true },
      });
      if (!freshContract) {
        throw Object.assign(new Error('Contract not found'), { statusCode: 404 });
      }

      if (aiResult.shouldUpdateContract && aiResult.updatedContract) {
        const stillCanMutate =
          isClient &&
          (freshContract.status === ContractStatus.DRAFT ||
            freshContract.status === ContractStatus.CHANGES_REQUESTED);
        if (!stillCanMutate) {
          throw Object.assign(
            new Error('Contract status changed while AI revision was running; please refresh and retry.'),
            { statusCode: 409 },
          );
        }

        await tx.contractMessage.create({
          data: {
            contractId: contract.id,
            senderUserId: req.user.id,
            senderRole: userRole,
            role: ContractMessageRole.USER,
            content: parsed.data.message,
          },
        });

        const nextDraft = aiResult.updatedContract;
        await tx.contractMilestone.deleteMany({ where: { contractId: contract.id } });
        return tx.contract.update({
          where: { id: contract.id },
          data: {
            title: nextDraft.title,
            summary: nextDraft.summary,
            scopeOfWork: nextDraft.scopeOfWork,
            deliverables: nextDraft.deliverables,
            totalAmount: nextDraft.totalAmount,
            currency: nextDraft.currency,
            paymentStructure: nextDraft.paymentStructure,
            estimatedTimeline: nextDraft.estimatedTimeline,
            revisionPolicy: nextDraft.revisionPolicy,
            ipOwnershipClause: nextDraft.ipOwnershipClause,
            confidentialityClause: nextDraft.confidentialityClause,
            terminationClause: nextDraft.terminationClause,
            customClauses: nextDraft.customClauses,
            aiProvider: aiResult.aiProvider,
            version: { increment: 1 },
            clientSignedAt: null,
            clientSignatureName: null,
            freelancerSignedAt: null,
            freelancerSignatureName: null,
            milestones: {
              create: nextDraft.milestones.map((m, idx) => ({
                orderIndex: idx + 1,
                title: m.title,
                description: m.description,
                deliverables: m.deliverables,
                acceptanceCriteria: m.acceptanceCriteria,
                amount: m.amount,
                estimatedDuration: m.estimatedDuration,
              })),
            },
            messages: {
              create: {
                role: ContractMessageRole.ASSISTANT,
                content: aiResult.assistantReply,
                contractSnapshot: {
                  version: freshContract.version + 1,
                  suggestedPrompts: aiResult.suggestedPrompts,
                },
              },
            },
          },
          include: CONTRACT_INCLUDE,
        });
      }

      await tx.contractMessage.create({
        data: {
          contractId: contract.id,
          senderUserId: req.user.id,
          senderRole: userRole,
          role: ContractMessageRole.USER,
          content: parsed.data.message,
        },
      });

      await tx.contractMessage.create({
        data: {
          contractId: contract.id,
          role: ContractMessageRole.ASSISTANT,
          content: aiResult.assistantReply,
          contractSnapshot: {
            version: freshContract.version,
            suggestedPrompts: aiResult.suggestedPrompts,
            suggestedChangeRequestNote: aiResult.suggestedChangeRequestNote ?? null,
          },
        },
      });

      return tx.contract.findUnique({
        where: { id: contract.id },
        include: CONTRACT_INCLUDE,
      });
    });

    if (aiResult.shouldUpdateContract) {
      await recordAuditLog({
        actorUserId: req.user.id,
        action: 'CONTRACT_AI_REVISED',
        entityType: 'Contract',
        entityId: contract.id,
        metadata: { version: updated.version, aiProvider: aiResult.aiProvider },
        req,
      });
      const recipients =
        updated.status === ContractStatus.DRAFT
          ? [contract.clientUserId]
          : [contract.clientUserId, contract.freelancerUserId];
      publishToUsers(recipients, 'contract_updated', {
        contractId: contract.id,
        status: updated.status,
      });
    }

    res.json({
      contract: formatContract(updated, req.user.id),
      updatedContractFields: Boolean(aiResult.shouldUpdateContract),
      suggestedChangeRequestNote: aiResult.suggestedChangeRequestNote ?? null,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Client endpoint: directly edits contract terms or milestones while DRAFT or CHANGES_REQUESTED.
 */
router.patch('/:contractId', requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const parsed = updateContractSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid contract update',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const contractId = req.params.contractId;
    const data = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Contract" WHERE id = ${contractId} FOR UPDATE`;
      const existing = await tx.contract.findUnique({
        where: { id: contractId },
        include: CONTRACT_INCLUDE,
      });

      if (!existing) {
        throw Object.assign(new Error('Contract not found'), { statusCode: 404 });
      }
      if (existing.clientUserId !== req.user.id) {
        throw Object.assign(new Error('Only the client owner can edit this contract'), {
          statusCode: 403,
        });
      }
      if (
        existing.status !== ContractStatus.DRAFT &&
        existing.status !== ContractStatus.CHANGES_REQUESTED
      ) {
        throw Object.assign(
          new Error('Only draft or change-requested contracts can be edited'),
          { statusCode: 409 },
        );
      }

      const nextTotal = data.totalAmount ?? existing.totalAmount;
      const sourceMilestones = data.milestones ?? existing.milestones;
      const normalizedMilestones = rebalanceMilestones(sourceMilestones, nextTotal);

      const validated = validateAndNormalizeContractDraft(
        {
          ...existing,
          ...data,
          totalAmount: nextTotal,
          milestones: normalizedMilestones,
        },
        existing,
      );

      await tx.contractMilestone.deleteMany({ where: { contractId: existing.id } });
      return tx.contract.update({
        where: { id: existing.id },
        data: {
          title: validated.title,
          summary: validated.summary,
          scopeOfWork: validated.scopeOfWork,
          deliverables: validated.deliverables,
          totalAmount: validated.totalAmount,
          currency: validated.currency,
          paymentStructure: validated.paymentStructure,
          estimatedTimeline: validated.estimatedTimeline,
          revisionPolicy: validated.revisionPolicy,
          ipOwnershipClause: validated.ipOwnershipClause,
          confidentialityClause: validated.confidentialityClause,
          terminationClause: validated.terminationClause,
          customClauses: validated.customClauses,
          version: { increment: 1 },
          clientSignedAt: null,
          clientSignatureName: null,
          freelancerSignedAt: null,
          freelancerSignatureName: null,
          milestones: {
            create: validated.milestones.map((m, idx) => ({
              orderIndex: idx + 1,
              title: m.title,
              description: m.description,
              deliverables: m.deliverables,
              acceptanceCriteria: m.acceptanceCriteria,
              amount: m.amount,
              estimatedDuration: m.estimatedDuration,
            })),
          },
        },
        include: CONTRACT_INCLUDE,
      });
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'CONTRACT_UPDATED',
      entityType: 'Contract',
      entityId: updated.id,
      metadata: { version: updated.version },
      req,
    });

    const recipients =
      updated.status === ContractStatus.DRAFT
        ? [updated.clientUserId]
        : [updated.clientUserId, updated.freelancerUserId];
    publishToUsers(recipients, 'contract_updated', {
      contractId: updated.id,
      status: updated.status,
    });

    res.json({ contract: formatContract(updated, req.user.id) });
  } catch (err) {
    next(err);
  }
});

/**
 * Client endpoint: sends a DRAFT or revised contract to the freelancer for review & signing.
 */
router.post('/:contractId/send', requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const contractId = req.params.contractId;
    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Contract" WHERE id = ${contractId} FOR UPDATE`;
      const existing = await tx.contract.findUnique({
        where: { id: contractId },
        include: CONTRACT_INCLUDE,
      });

      if (!existing) {
        throw Object.assign(new Error('Contract not found'), { statusCode: 404 });
      }
      if (existing.clientUserId !== req.user.id) {
        throw Object.assign(new Error('Only the client owner can send this contract'), {
          statusCode: 403,
        });
      }
      if (
        existing.status !== ContractStatus.DRAFT &&
        existing.status !== ContractStatus.CHANGES_REQUESTED
      ) {
        throw Object.assign(new Error('Contract has already been sent or finalized'), {
          statusCode: 400,
        });
      }

      return tx.contract.update({
        where: { id: existing.id },
        data: {
          status: ContractStatus.SENT_FOR_REVIEW,
          sentAt: new Date(),
          changeRequestNote: null,
          messages: {
            create: {
              role: ContractMessageRole.SYSTEM,
              content: `${existing.client.fullName} sent contract v${existing.version} (${existing.contractCode}) to ${existing.freelancer.fullName} for review and signature.`,
            },
          },
        },
        include: CONTRACT_INCLUDE,
      });
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'CONTRACT_SENT_FOR_REVIEW',
      entityType: 'Contract',
      entityId: updated.id,
      metadata: { contractCode: updated.contractCode, version: updated.version },
      req,
    });

    await notifyProjectChatSafely(
      updated.conversationId,
      req.user.id,
      `[Contract ${updated.contractCode} v${updated.version}] Sent "${updated.title}" (${updated.currency} ${updated.totalAmount.toLocaleString()}) for your review in the Contracts workspace.`,
    );

    const recipients =
      updated.status === ContractStatus.DRAFT
        ? [updated.clientUserId]
        : [updated.clientUserId, updated.freelancerUserId];
    publishToUsers(recipients, 'contract_updated', {
      contractId: updated.id,
      status: updated.status,
    });

    res.json({ contract: formatContract(updated, req.user.id) });
  } catch (err) {
    next(err);
  }
});

/**
 * Freelancer endpoint: requests revisions on a SENT_FOR_REVIEW contract with a note.
 */
router.post(
  '/:contractId/request-changes',
  requireRole(RoleType.FREELANCER),
  async (req, res, next) => {
    try {
      const parsed = requestChangesSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Please enter change details',
        });
        return;
      }

      const contractId = req.params.contractId;
      const updated = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Contract" WHERE id = ${contractId} FOR UPDATE`;
        const existing = await tx.contract.findUnique({
          where: { id: contractId },
          include: CONTRACT_INCLUDE,
        });

        if (!existing) {
          throw Object.assign(new Error('Contract not found'), { statusCode: 404 });
        }
        if (existing.freelancerUserId !== req.user.id) {
          throw Object.assign(new Error('You do not have access to this contract'), {
            statusCode: 403,
          });
        }
        if (existing.status !== ContractStatus.SENT_FOR_REVIEW) {
          throw Object.assign(
            new Error('Changes can only be requested while a contract is awaiting review'),
            { statusCode: 400 },
          );
        }

        return tx.contract.update({
          where: { id: existing.id },
          data: {
            status: ContractStatus.CHANGES_REQUESTED,
            changeRequestNote: parsed.data.note,
            clientSignedAt: null,
            clientSignatureName: null,
            freelancerSignedAt: null,
            freelancerSignatureName: null,
            messages: {
              create: {
                role: ContractMessageRole.SYSTEM,
                content: `${existing.freelancer.fullName} requested contract changes: "${parsed.data.note}"`,
              },
            },
          },
          include: CONTRACT_INCLUDE,
        });
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        action: 'CONTRACT_CHANGES_REQUESTED',
        entityType: 'Contract',
        entityId: updated.id,
        metadata: { contractCode: updated.contractCode },
        req,
      });

      await notifyProjectChatSafely(
        updated.conversationId,
        req.user.id,
        `[Contract ${updated.contractCode}] Requested changes: ${parsed.data.note}`,
      );

      publishToUsers([updated.clientUserId, updated.freelancerUserId], 'contract_updated', {
        contractId: updated.id,
        status: updated.status,
      });

      res.json({ contract: formatContract(updated, req.user.id) });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * Dual-party e-signature endpoint. When both Client and Freelancer sign, contract becomes SIGNED_ACTIVE.
 */
router.post('/:contractId/sign', async (req, res, next) => {
  try {
    const parsed = signContractSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Signature name is required',
      });
      return;
    }

    const contractId = req.params.contractId;
    const now = new Date();
    const signatureName = parsed.data.signatureName;

    const signOutcome = await prisma.$transaction(async (tx) => {
      // Lock the contract row so concurrent client & freelancer sign calls cannot both see half-signed state.
      await tx.$queryRaw`SELECT id FROM "Contract" WHERE id = ${contractId} FOR UPDATE`;

      const existing = await tx.contract.findUnique({
        where: { id: contractId },
        include: CONTRACT_INCLUDE,
      });

      if (!existing) {
        return { errorStatus: 404, error: 'Contract not found' };
      }

      const isClient = existing.clientUserId === req.user.id;
      const isFreelancer = existing.freelancerUserId === req.user.id;
      if (!isClient && !isFreelancer) {
        return { errorStatus: 403, error: 'You do not have access to this contract' };
      }

      if (
        existing.status === ContractStatus.SIGNED_ACTIVE ||
        existing.status === ContractStatus.COMPLETED ||
        existing.status === ContractStatus.CANCELLED
      ) {
        return { errorStatus: 400, error: 'This contract is already finalized' };
      }

      if (isClient) {
        if (existing.clientSignedAt) {
          return { errorStatus: 400, error: 'Client has already signed this contract version' };
        }
        const bothSigned = Boolean(existing.freelancerSignedAt);
        const nextStatus = bothSigned
          ? ContractStatus.SIGNED_ACTIVE
          : ContractStatus.SENT_FOR_REVIEW;

        const updated = await tx.contract.update({
          where: { id: existing.id },
          data: {
            clientSignedAt: now,
            clientSignatureName: signatureName,
            sentAt: existing.sentAt ?? now,
            changeRequestNote: null,
            status: nextStatus,
            messages: {
              create: {
                role: ContractMessageRole.SYSTEM,
                content: bothSigned
                  ? `${signatureName} (Client) signed. Both parties have signed — contract ${existing.contractCode} is now SIGNED_ACTIVE.`
                  : `${signatureName} (Client) signed and sent contract ${existing.contractCode} for ${existing.freelancer.fullName}'s signature.`,
              },
            },
          },
          include: CONTRACT_INCLUDE,
        });

        return { updated, isClient: true, bothSigned };
      }

      if (existing.status !== ContractStatus.SENT_FOR_REVIEW) {
        return {
          errorStatus: 400,
          error: 'Contract must be sent for review before freelancer signature',
        };
      }
      if (existing.freelancerSignedAt) {
        return { errorStatus: 400, error: 'Freelancer has already signed this contract version' };
      }

      const bothSigned = Boolean(existing.clientSignedAt);
      const nextStatus = bothSigned
        ? ContractStatus.SIGNED_ACTIVE
        : ContractStatus.SENT_FOR_REVIEW;

      const updated = await tx.contract.update({
        where: { id: existing.id },
        data: {
          freelancerSignedAt: now,
          freelancerSignatureName: signatureName,
          status: nextStatus,
          messages: {
            create: {
              role: ContractMessageRole.SYSTEM,
              content: bothSigned
                ? `${signatureName} (Freelancer) signed. Both parties have signed — contract ${existing.contractCode} is now SIGNED_ACTIVE.`
                : `${signatureName} (Freelancer) signed contract ${existing.contractCode}. Awaiting client countersignature.`,
            },
          },
        },
        include: CONTRACT_INCLUDE,
      });

      return { updated, isClient: false, bothSigned };
    });

    if (signOutcome.errorStatus) {
      res.status(signOutcome.errorStatus).json({ error: signOutcome.error });
      return;
    }

    const { updated, isClient, bothSigned } = signOutcome;

    await recordAuditLog({
      actorUserId: req.user.id,
      action: bothSigned
        ? 'CONTRACT_ACTIVATED'
        : isClient
          ? 'CONTRACT_CLIENT_SIGNED'
          : 'CONTRACT_FREELANCER_SIGNED',
      entityType: 'Contract',
      entityId: updated.id,
      metadata: { contractCode: updated.contractCode, status: updated.status },
      req,
    });

    await notifyProjectChatSafely(
      updated.conversationId,
      req.user.id,
      isClient
        ? bothSigned
          ? `[Contract ${updated.contractCode}] Signed and activated by both parties!`
          : `[Contract ${updated.contractCode}] Signed by ${signatureName} and sent for your review & signature.`
        : bothSigned
          ? `[Contract ${updated.contractCode}] Signed by ${signatureName} — contract is now active!`
          : `[Contract ${updated.contractCode}] Signed by ${signatureName}. Ready for your final countersignature.`,
    );

    const recipients =
      updated.status === ContractStatus.DRAFT
        ? [updated.clientUserId]
        : [updated.clientUserId, updated.freelancerUserId];
    publishToUsers(recipients, 'contract_updated', {
      contractId: updated.id,
      status: updated.status,
    });

    res.json({ contract: formatContract(updated, req.user.id) });
  } catch (err) {
    next(err);
  }
});

/**
 * Pre-payout contract cancellation.
 * If escrow was funded and no milestone has been approved/released, refunds held escrow automatically.
 */
router.post('/:contractId/cancel', async (req, res, next) => {
  try {
    const parsed = cancelContractSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Cancellation reason is required' });
      return;
    }

    const contractId = req.params.contractId;
    const now = new Date();

    const { updated, previousStatus, wasDraft, refundAmount } = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Contract" WHERE id = ${contractId} FOR UPDATE`;

        const contract = await tx.contract.findUnique({
          where: { id: contractId },
          include: CONTRACT_INCLUDE,
        });
        if (!contract) {
          throw Object.assign(new Error('Contract not found'), { statusCode: 404 });
        }
        const isClient = contract.clientUserId === req.user.id;
        const isFreelancer = contract.freelancerUserId === req.user.id;
        if (!isClient && !isFreelancer) {
          throw Object.assign(new Error('You do not have access to this contract'), {
            statusCode: 403,
          });
        }

        if (
          contract.status === ContractStatus.COMPLETED ||
          contract.status === ContractStatus.CANCELLED
        ) {
          throw Object.assign(
            new Error(`Contract is already ${contract.status.toLowerCase()}.`),
            { statusCode: 409 },
          );
        }
        if (contract.status === ContractStatus.DRAFT && !isClient) {
          throw Object.assign(new Error('Only the client can cancel a draft contract.'), {
            statusCode: 403,
          });
        }

        const hasOpenDispute = (contract.disputes ?? []).some((d) =>
          [
            DisputeStatus.OPEN,
            DisputeStatus.UNDER_REVIEW,
            DisputeStatus.PROPOSAL_PENDING,
          ].includes(d.status),
        );
        if (hasOpenDispute) {
          throw Object.assign(
            new Error(
              'An active dispute exists on this contract. Resolve or propose mutual cancellation in Disputes.',
            ),
            { statusCode: 409 },
          );
        }

        const hasApprovedMilestone = (contract.milestones ?? []).some(
          (m) => m.status === ContractMilestoneStatus.APPROVED,
        );
        if ((contract.escrowReleasedAmount ?? 0) > 0 || hasApprovedMilestone) {
          throw Object.assign(
            new Error(
              'Payouts or approved milestones already exist on this contract. Open a Dispute to negotiate a partial split or mutual settlement.',
            ),
            { statusCode: 409 },
          );
        }

        const draftFlag = contract.status === ContractStatus.DRAFT;
        const computedRefund = Math.max(
          0,
          (contract.escrowFundedAmount ?? 0) -
            (contract.escrowReleasedAmount ?? 0) -
            (contract.escrowRefundedAmount ?? 0),
        );
        const actorRole = isClient ? RoleType.CLIENT : RoleType.FREELANCER;

        if (computedRefund > 0) {
          await tx.escrowTransaction.create({
            data: {
              referenceCode: generateEscrowRefCode(),
              contractId: contract.id,
              clientUserId: contract.clientUserId,
              freelancerUserId: contract.freelancerUserId,
              type: EscrowTransactionType.REFUND,
              status: EscrowTransactionStatus.REFUNDED,
              amount: computedRefund,
              currency: contract.currency,
              note: `Pre-payout contract cancellation refund: ${parsed.data.reason}`,
            },
          });
        }

        const nextContract = await tx.contract.update({
          where: { id: contract.id },
          data: {
            status: ContractStatus.CANCELLED,
            cancelledAt: now,
            cancellationReason: parsed.data.reason,
            ...(computedRefund > 0
              ? { escrowRefundedAmount: { increment: computedRefund } }
              : {}),
          },
          include: CONTRACT_INCLUDE,
        });

        await tx.contractMessage.create({
          data: {
            contractId: contract.id,
            senderUserId: req.user.id,
            senderRole: actorRole,
            role: ContractMessageRole.SYSTEM,
            content:
              computedRefund > 0
                ? `Contract cancelled (${actorRole}): ${parsed.data.reason}. Held escrow of ${contract.currency} ${computedRefund} refunded to client.`
                : `Contract cancelled (${actorRole}): ${parsed.data.reason}.`,
          },
        });

        return {
          updated: nextContract,
          previousStatus: contract.status,
          wasDraft: draftFlag,
          refundAmount: computedRefund,
        };
      },
    );

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'contract.cancelled',
      entityType: 'Contract',
      entityId: updated.id,
      metadata: {
        previousStatus,
        reason: parsed.data.reason,
        refundAmount,
      },
      req,
    });

    if (!wasDraft) {
      await notifyProjectChatSafely(
        updated.conversationId,
        req.user.id,
        refundAmount > 0
          ? `Contract "${updated.title}" (${updated.contractCode}) was cancelled. Held escrow of ${updated.currency} ${refundAmount.toLocaleString()} was refunded.`
          : `Contract "${updated.title}" (${updated.contractCode}) was cancelled.`,
      );
    }

    const recipients = wasDraft
      ? [updated.clientUserId]
      : [updated.clientUserId, updated.freelancerUserId];
    publishToUsers(recipients, 'contract_updated', {
      contractId: updated.id,
      status: updated.status,
    });

    if (refundAmount > 0) {
      publishToUsers([updated.clientUserId, updated.freelancerUserId], 'escrow_updated', {
        contractId: updated.id,
        typeName: EscrowTransactionType.REFUND,
        amount: refundAmount,
      });
    }

    res.json({ contract: formatContract(updated, req.user.id), refundAmount });
  } catch (err) {
    next(err);
  }
});

export default router;

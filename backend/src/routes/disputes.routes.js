import { Router } from 'express';
import { z } from 'zod';
import {
  ContractMessageRole,
  ContractStatus,
  DisputeProposalAction,
  DisputeReason,
  DisputeStatus,
  EscrowTransactionStatus,
  EscrowTransactionType,
  RoleType,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { publishToUsers } from '../lib/chatEvents.js';
import { createAndBroadcastMessage } from '../lib/chatService.js';
import { requireAuth } from '../middleware/auth.js';
import {
  computeRemainingHeldEscrow,
  mediateContractDispute,
} from '../services/ai/disputeAgent.js';
import { generateEscrowRefCode } from './financials.routes.js';

const router = Router();

export const ACTIVE_DISPUTE_STATUSES = [
  DisputeStatus.OPEN,
  DisputeStatus.UNDER_REVIEW,
  DisputeStatus.PROPOSAL_PENDING,
];

const openDisputeSchema = z.object({
  contractId: z.string().min(1, 'contractId is required'),
  milestoneId: z.string().min(1).optional().nullable(),
  reason: z.nativeEnum(DisputeReason),
  title: z.string().trim().min(4, 'Dispute title must be at least 4 characters').max(140),
  description: z
    .string()
    .trim()
    .min(12, 'Please describe the issue in at least 12 characters')
    .max(3000),
  evidenceNotes: z.string().trim().max(2000).optional().nullable(),
});

const proposeResolutionSchema = z.object({
  outcome: z.nativeEnum(DisputeProposalAction),
  refundAmount: z.number().int().min(0).optional(),
  note: z.string().trim().max(1000).optional().nullable(),
});

const respondProposalSchema = z.object({
  decision: z.enum(['ACCEPT', 'REJECT']),
  note: z.string().trim().max(1000).optional().nullable(),
});

const withdrawDisputeSchema = z.object({
  note: z.string().trim().max(600).optional().nullable(),
});

const DISPUTE_INCLUDE = {
  contract: {
    select: {
      id: true,
      contractCode: true,
      title: true,
      currency: true,
      totalAmount: true,
      status: true,
      clientUserId: true,
      freelancerUserId: true,
      conversationId: true,
      escrowFundedAmount: true,
      escrowReleasedAmount: true,
      escrowRefundedAmount: true,
      cancelledAt: true,
      cancellationReason: true,
      client: { select: { id: true, fullName: true } },
      freelancer: { select: { id: true, fullName: true } },
      milestones: {
        orderBy: { orderIndex: 'asc' },
        select: {
          id: true,
          orderIndex: true,
          title: true,
          amount: true,
          status: true,
          latestAiScore: true,
          latestAiVerdict: true,
        },
      },
    },
  },
  milestone: {
    select: {
      id: true,
      orderIndex: true,
      title: true,
      amount: true,
      status: true,
      latestAiScore: true,
      latestAiVerdict: true,
    },
  },
  openedBy: {
    select: { id: true, fullName: true },
  },
  proposedBy: {
    select: { id: true, fullName: true },
  },
};

export function validateProposalAmounts(outcome, remainingHeld, rawRefundAmount) {
  if (outcome === DisputeProposalAction.RESUME_WORK) {
    return { valid: true, refundAmount: 0, releaseAmount: 0 };
  }

  if (
    outcome === DisputeProposalAction.FULL_REFUND ||
    outcome === DisputeProposalAction.MUTUAL_CANCEL
  ) {
    return { valid: true, refundAmount: remainingHeld, releaseAmount: 0 };
  }

  if (outcome === DisputeProposalAction.PARTIAL_SPLIT) {
    if (remainingHeld < 2) {
      return {
        valid: false,
        error: 'Partial escrow split requires at least 2 units remaining in held escrow.',
      };
    }
    if (typeof rawRefundAmount !== 'number' || !Number.isInteger(rawRefundAmount)) {
      return {
        valid: false,
        error: 'Provide an integer refundAmount for a partial split proposal.',
      };
    }
    if (rawRefundAmount < 1 || rawRefundAmount >= remainingHeld) {
      return {
        valid: false,
        error: `Partial split refundAmount must be between 1 and ${remainingHeld - 1}.`,
      };
    }
    return {
      valid: true,
      refundAmount: rawRefundAmount,
      releaseAmount: remainingHeld - rawRefundAmount,
    };
  }

  return { valid: false, error: 'Unsupported dispute proposal outcome.' };
}

function formatDispute(dispute, viewerUserId) {
  const remainingHeldEscrow = computeRemainingHeldEscrow(dispute.contract);
  const isActive = ACTIVE_DISPUTE_STATUSES.includes(dispute.status);
  const isOpener = dispute.openedByUserId === viewerUserId;
  const isProposer = dispute.proposedByUserId === viewerUserId;

  return {
    id: dispute.id,
    contractId: dispute.contractId,
    milestoneId: dispute.milestoneId,
    openedByUserId: dispute.openedByUserId,
    openedByName: dispute.openedBy?.fullName ?? null,
    openedByRole: dispute.openedByRole,
    reason: dispute.reason,
    title: dispute.title,
    description: dispute.description,
    evidenceNotes: dispute.evidenceNotes,
    status: dispute.status,
    proposedOutcome: dispute.proposedOutcome,
    proposedRefundAmount: dispute.proposedRefundAmount,
    proposedReleaseAmount: dispute.proposedReleaseAmount,
    proposedByUserId: dispute.proposedByUserId,
    proposedByName: dispute.proposedBy?.fullName ?? null,
    proposalNote: dispute.proposalNote,
    aiMediationSummary: dispute.aiMediationSummary,
    aiRecommendedOutcome: dispute.aiRecommendedOutcome,
    aiSuggestedRefundAmount: dispute.aiSuggestedRefundAmount,
    aiProvider: dispute.aiProvider,
    resolutionNote: dispute.resolutionNote,
    resolvedAt: dispute.resolvedAt,
    createdAt: dispute.createdAt,
    updatedAt: dispute.updatedAt,
    remainingHeldEscrow,
    contract: {
      id: dispute.contract.id,
      contractCode: dispute.contract.contractCode,
      title: dispute.contract.title,
      currency: dispute.contract.currency,
      totalAmount: dispute.contract.totalAmount,
      status: dispute.contract.status,
      escrowFundedAmount: dispute.contract.escrowFundedAmount,
      escrowReleasedAmount: dispute.contract.escrowReleasedAmount,
      escrowRefundedAmount: dispute.contract.escrowRefundedAmount,
      client: dispute.contract.client,
      freelancer: dispute.contract.freelancer,
    },
    milestone: dispute.milestone,
    permissions: {
      viewerRole:
        dispute.contract.clientUserId === viewerUserId ? RoleType.CLIENT : RoleType.FREELANCER,
      canPropose: isActive,
      canRespond:
        dispute.status === DisputeStatus.PROPOSAL_PENDING &&
        Boolean(dispute.proposedByUserId) &&
        !isProposer,
      canWithdraw: isActive && isOpener,
    },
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
    console.warn('[Disputes] Skipped chat notice broadcast:', err?.message || err);
  }
}

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const role = req.user.primaryRole;
    if (role !== RoleType.CLIENT && role !== RoleType.FREELANCER) {
      res.status(403).json({ error: 'Select a client or freelancer role first' });
      return;
    }

    const disputes = await prisma.contractDispute.findMany({
      where: {
        contract: {
          OR: [{ clientUserId: userId }, { freelancerUserId: userId }],
        },
      },
      orderBy: { updatedAt: 'desc' },
      include: DISPUTE_INCLUDE,
    });

    const formatted = disputes.map((d) => formatDispute(d, userId));
    const openCount = formatted.filter((d) => ACTIVE_DISPUTE_STATUSES.includes(d.status)).length;
    const resolvedCount = formatted.filter((d) =>
      [
        DisputeStatus.RESOLVED_REFUND,
        DisputeStatus.RESOLVED_SPLIT,
        DisputeStatus.RESOLVED_RESUME,
        DisputeStatus.WITHDRAWN,
      ].includes(d.status),
    ).length;

    res.json({
      disputes: formatted,
      summary: {
        total: formatted.length,
        openCount,
        resolvedCount,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/contract/:contractId', async (req, res, next) => {
  try {
    const contract = await prisma.contract.findUnique({
      where: { id: req.params.contractId },
      select: { id: true, clientUserId: true, freelancerUserId: true },
    });
    if (!contract) {
      res.status(404).json({ error: 'Contract not found' });
      return;
    }
    if (contract.clientUserId !== req.user.id && contract.freelancerUserId !== req.user.id) {
      res.status(403).json({ error: 'You do not have access to this contract' });
      return;
    }

    const disputes = await prisma.contractDispute.findMany({
      where: { contractId: contract.id },
      orderBy: { createdAt: 'desc' },
      include: DISPUTE_INCLUDE,
    });

    res.json({
      disputes: disputes.map((d) => formatDispute(d, req.user.id)),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = openDisputeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid dispute input' });
      return;
    }

    const { contractId, milestoneId, reason, title, description, evidenceNotes } = parsed.data;

    const contract = await prisma.contract.findUnique({
      where: { id: contractId },
      include: {
        milestones: { orderBy: { orderIndex: 'asc' } },
      },
    });
    if (!contract) {
      res.status(404).json({ error: 'Contract not found' });
      return;
    }
    if (contract.clientUserId !== req.user.id && contract.freelancerUserId !== req.user.id) {
      res.status(403).json({ error: 'Only contract participants can open a dispute' });
      return;
    }
    if (contract.status !== ContractStatus.SIGNED_ACTIVE) {
      res.status(409).json({
        error: 'Disputes can only be opened on signed active contracts.',
      });
      return;
    }

    const existingActive = await prisma.contractDispute.findFirst({
      where: {
        contractId: contract.id,
        status: { in: ACTIVE_DISPUTE_STATUSES },
      },
      select: { id: true },
    });
    if (existingActive) {
      res.status(409).json({
        error: 'An active dispute is already open on this contract.',
      });
      return;
    }

    let targetMilestone = null;
    if (milestoneId) {
      targetMilestone = contract.milestones.find((m) => m.id === milestoneId) ?? null;
      if (!targetMilestone) {
        res.status(400).json({ error: 'Referenced milestone does not belong to this contract.' });
        return;
      }
    }

    const openedByRole =
      contract.clientUserId === req.user.id ? RoleType.CLIENT : RoleType.FREELANCER;

    const mediation = await mediateContractDispute({
      contract,
      milestone: targetMilestone,
      reason,
      openedByRole,
      title,
      description,
      evidenceNotes,
    });

    const created = await prisma.$transaction(async (tx) => {
      const dispute = await tx.contractDispute.create({
        data: {
          contractId: contract.id,
          milestoneId: targetMilestone?.id ?? null,
          openedByUserId: req.user.id,
          openedByRole,
          reason,
          title,
          description,
          evidenceNotes: evidenceNotes || null,
          status: DisputeStatus.OPEN,
          aiMediationSummary: mediation.aiMediationSummary,
          aiRecommendedOutcome: mediation.aiRecommendedOutcome,
          aiSuggestedRefundAmount: mediation.aiSuggestedRefundAmount,
          aiProvider: mediation.aiProvider,
        },
        include: DISPUTE_INCLUDE,
      });

      await tx.contractMessage.create({
        data: {
          contractId: contract.id,
          senderUserId: req.user.id,
          senderRole: openedByRole,
          role: ContractMessageRole.SYSTEM,
          content: `Dispute opened (${reason}): "${title}". Milestone payouts and approvals are paused until resolved.`,
        },
      });

      return dispute;
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'dispute.opened',
      entityType: 'ContractDispute',
      entityId: created.id,
      metadata: {
        contractId: contract.id,
        reason,
        milestoneId: targetMilestone?.id ?? null,
        aiRecommendedOutcome: mediation.aiRecommendedOutcome,
      },
      req,
    });

    await notifyProjectChatSafely(
      contract.conversationId,
      req.user.id,
      `Dispute opened on "${contract.title}" (${contract.contractCode}): ${title}. Escrow payouts are paused pending resolution.`,
    );

    publishToUsers([contract.clientUserId, contract.freelancerUserId], 'dispute_updated', {
      disputeId: created.id,
      contractId: contract.id,
      status: created.status,
    });

    res.status(201).json({ dispute: formatDispute(created, req.user.id) });
  } catch (err) {
    next(err);
  }
});

router.post('/:disputeId/propose', async (req, res, next) => {
  try {
    const parsed = proposeResolutionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid proposal payload' });
      return;
    }

    const dispute = await prisma.contractDispute.findUnique({
      where: { id: req.params.disputeId },
      include: DISPUTE_INCLUDE,
    });
    if (!dispute) {
      res.status(404).json({ error: 'Dispute not found' });
      return;
    }
    if (
      dispute.contract.clientUserId !== req.user.id &&
      dispute.contract.freelancerUserId !== req.user.id
    ) {
      res.status(403).json({ error: 'Only contract participants can propose a resolution' });
      return;
    }
    if (!ACTIVE_DISPUTE_STATUSES.includes(dispute.status)) {
      res.status(409).json({ error: 'This dispute is already resolved or withdrawn.' });
      return;
    }

    const remainingHeld = computeRemainingHeldEscrow(dispute.contract);
    const { outcome, refundAmount, note } = parsed.data;
    const validation = validateProposalAmounts(outcome, remainingHeld, refundAmount);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const proposerRole =
      dispute.contract.clientUserId === req.user.id ? RoleType.CLIENT : RoleType.FREELANCER;

    const updated = await prisma.$transaction(async (tx) => {
      const nextDispute = await tx.contractDispute.update({
        where: { id: dispute.id },
        data: {
          status: DisputeStatus.PROPOSAL_PENDING,
          proposedOutcome: outcome,
          proposedRefundAmount: validation.refundAmount,
          proposedReleaseAmount: validation.releaseAmount,
          proposedByUserId: req.user.id,
          proposalNote: note || null,
        },
        include: DISPUTE_INCLUDE,
      });

      await tx.contractMessage.create({
        data: {
          contractId: dispute.contractId,
          senderUserId: req.user.id,
          senderRole: proposerRole,
          role: ContractMessageRole.SYSTEM,
          content: `Settlement proposed (${outcome}): Refund ${dispute.contract.currency} ${validation.refundAmount}, Release ${dispute.contract.currency} ${validation.releaseAmount}.`,
        },
      });

      return nextDispute;
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'dispute.proposal_submitted',
      entityType: 'ContractDispute',
      entityId: updated.id,
      metadata: {
        contractId: dispute.contractId,
        outcome,
        refundAmount: validation.refundAmount,
        releaseAmount: validation.releaseAmount,
      },
      req,
    });

    await notifyProjectChatSafely(
      dispute.contract.conversationId,
      req.user.id,
      `Settlement proposed on "${dispute.contract.title}": ${outcome} (Refund ${dispute.contract.currency} ${validation.refundAmount.toLocaleString()}, Release ${dispute.contract.currency} ${validation.releaseAmount.toLocaleString()}).`,
    );

    publishToUsers(
      [dispute.contract.clientUserId, dispute.contract.freelancerUserId],
      'dispute_updated',
      {
        disputeId: updated.id,
        contractId: updated.contractId,
        status: updated.status,
      },
    );

    res.json({ dispute: formatDispute(updated, req.user.id) });
  } catch (err) {
    next(err);
  }
});

router.post('/:disputeId/respond', async (req, res, next) => {
  try {
    const parsed = respondProposalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid response payload' });
      return;
    }

    const dispute = await prisma.contractDispute.findUnique({
      where: { id: req.params.disputeId },
      include: DISPUTE_INCLUDE,
    });
    if (!dispute) {
      res.status(404).json({ error: 'Dispute not found' });
      return;
    }
    if (
      dispute.contract.clientUserId !== req.user.id &&
      dispute.contract.freelancerUserId !== req.user.id
    ) {
      res.status(403).json({ error: 'Only contract participants can respond to proposals' });
      return;
    }
    if (dispute.status !== DisputeStatus.PROPOSAL_PENDING || !dispute.proposedOutcome) {
      res.status(409).json({ error: 'No pending settlement proposal exists for this dispute.' });
      return;
    }
    if (dispute.proposedByUserId === req.user.id) {
      res.status(403).json({ error: 'The counterparty must accept or reject your proposal.' });
      return;
    }

    const responderRole =
      dispute.contract.clientUserId === req.user.id ? RoleType.CLIENT : RoleType.FREELANCER;
    const { decision, note } = parsed.data;

    if (decision === 'REJECT') {
      const updated = await prisma.$transaction(async (tx) => {
        const nextDispute = await tx.contractDispute.update({
          where: { id: dispute.id },
          data: {
            status: DisputeStatus.UNDER_REVIEW,
            proposedOutcome: null,
            proposedRefundAmount: null,
            proposedReleaseAmount: null,
            proposedByUserId: null,
            proposalNote: note || null,
          },
          include: DISPUTE_INCLUDE,
        });

        await tx.contractMessage.create({
          data: {
            contractId: dispute.contractId,
            senderUserId: req.user.id,
            senderRole: responderRole,
            role: ContractMessageRole.SYSTEM,
            content: `Settlement proposal rejected${note ? `: ${note}` : '.'}`,
          },
        });

        return nextDispute;
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        action: 'dispute.proposal_rejected',
        entityType: 'ContractDispute',
        entityId: updated.id,
        metadata: { contractId: dispute.contractId, note: note || null },
        req,
      });

      publishToUsers(
        [dispute.contract.clientUserId, dispute.contract.freelancerUserId],
        'dispute_updated',
        {
          disputeId: updated.id,
          contractId: updated.contractId,
          status: updated.status,
        },
      );

      res.json({ dispute: formatDispute(updated, req.user.id) });
      return;
    }

    // ACCEPT: execute settlement atomically
    const now = new Date();
    const outcome = dispute.proposedOutcome;
    const refundAmount = dispute.proposedRefundAmount ?? 0;
    const releaseAmount = dispute.proposedReleaseAmount ?? 0;
    const outcomeToDisputeStatus =
      outcome === DisputeProposalAction.RESUME_WORK
        ? DisputeStatus.RESOLVED_RESUME
        : outcome === DisputeProposalAction.PARTIAL_SPLIT
          ? DisputeStatus.RESOLVED_SPLIT
          : DisputeStatus.RESOLVED_REFUND;
    const cancelsContract = outcome !== DisputeProposalAction.RESUME_WORK;

    const result = await prisma.$transaction(async (tx) => {
      const freshContract = await tx.contract.findUnique({
        where: { id: dispute.contractId },
        select: {
          id: true,
          status: true,
          currency: true,
          clientUserId: true,
          freelancerUserId: true,
          escrowFundedAmount: true,
          escrowReleasedAmount: true,
          escrowRefundedAmount: true,
        },
      });
      if (!freshContract || freshContract.status !== ContractStatus.SIGNED_ACTIVE) {
        throw Object.assign(new Error('Contract is no longer active.'), { statusCode: 409 });
      }
      const remainingHeld = computeRemainingHeldEscrow(freshContract);
      if (refundAmount + releaseAmount > remainingHeld) {
        throw Object.assign(
          new Error('Settlement exceeds remaining held escrow balance.'),
          { statusCode: 409 },
        );
      }

      if (refundAmount > 0) {
        await tx.escrowTransaction.create({
          data: {
            referenceCode: generateEscrowRefCode(),
            contractId: freshContract.id,
            clientUserId: freshContract.clientUserId,
            freelancerUserId: freshContract.freelancerUserId,
            type: EscrowTransactionType.REFUND,
            status: EscrowTransactionStatus.REFUNDED,
            amount: refundAmount,
            currency: freshContract.currency,
            note: `Dispute settlement refund (${outcome}): ${dispute.title}`,
          },
        });
      }

      if (releaseAmount > 0) {
        await tx.escrowTransaction.create({
          data: {
            referenceCode: generateEscrowRefCode(),
            contractId: freshContract.id,
            clientUserId: freshContract.clientUserId,
            freelancerUserId: freshContract.freelancerUserId,
            type: EscrowTransactionType.MILESTONE_RELEASED,
            status: EscrowTransactionStatus.RELEASED,
            amount: releaseAmount,
            currency: freshContract.currency,
            note: `Dispute partial settlement release: ${dispute.title}`,
          },
        });
      }

      if (cancelsContract) {
        await tx.contract.update({
          where: { id: freshContract.id },
          data: {
            status: ContractStatus.CANCELLED,
            cancelledAt: now,
            cancellationReason: note || `Resolved via dispute (${outcome}): ${dispute.title}`,
            ...(refundAmount > 0
              ? { escrowRefundedAmount: { increment: refundAmount } }
              : {}),
            ...(releaseAmount > 0
              ? { escrowReleasedAmount: { increment: releaseAmount } }
              : {}),
          },
        });
      }

      const resolvedDispute = await tx.contractDispute.update({
        where: { id: dispute.id },
        data: {
          status: outcomeToDisputeStatus,
          resolutionNote: note || `Agreed to ${outcome}`,
          resolvedAt: now,
        },
        include: DISPUTE_INCLUDE,
      });

      await tx.contractMessage.create({
        data: {
          contractId: freshContract.id,
          senderUserId: req.user.id,
          senderRole: responderRole,
          role: ContractMessageRole.SYSTEM,
          content: cancelsContract
            ? `Dispute resolved (${outcome}): Contract cancelled. Refunded ${freshContract.currency} ${refundAmount}, released ${freshContract.currency} ${releaseAmount}.`
            : `Dispute resolved (${outcome}): Contract work resumed with escrow intact.`,
        },
      });

      return resolvedDispute;
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'dispute.resolved',
      entityType: 'ContractDispute',
      entityId: result.id,
      metadata: {
        contractId: dispute.contractId,
        outcome,
        status: outcomeToDisputeStatus,
        refundAmount,
        releaseAmount,
      },
      req,
    });

    await notifyProjectChatSafely(
      dispute.contract.conversationId,
      req.user.id,
      cancelsContract
        ? `Dispute settled (${outcome}) on "${dispute.contract.title}". Contract closed; refunded ${dispute.contract.currency} ${refundAmount.toLocaleString()}, released ${dispute.contract.currency} ${releaseAmount.toLocaleString()}.`
        : `Dispute settled (${outcome}) on "${dispute.contract.title}". Active milestone delivery has resumed.`,
    );

    const participants = [dispute.contract.clientUserId, dispute.contract.freelancerUserId];
    publishToUsers(participants, 'dispute_updated', {
      disputeId: result.id,
      contractId: result.contractId,
      status: result.status,
    });
    if (cancelsContract) {
      publishToUsers(participants, 'contract_updated', {
        contractId: result.contractId,
        status: ContractStatus.CANCELLED,
      });
    }
    if (refundAmount > 0 || releaseAmount > 0) {
      publishToUsers(participants, 'escrow_updated', {
        contractId: result.contractId,
        typeName: refundAmount > 0 ? EscrowTransactionType.REFUND : EscrowTransactionType.MILESTONE_RELEASED,
        amount: refundAmount > 0 ? refundAmount : releaseAmount,
      });
    }

    res.json({ dispute: formatDispute(result, req.user.id) });
  } catch (err) {
    if (err?.statusCode) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    next(err);
  }
});

router.post('/:disputeId/withdraw', async (req, res, next) => {
  try {
    const parsed = withdrawDisputeSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid withdraw payload' });
      return;
    }

    const dispute = await prisma.contractDispute.findUnique({
      where: { id: req.params.disputeId },
      include: DISPUTE_INCLUDE,
    });
    if (!dispute) {
      res.status(404).json({ error: 'Dispute not found' });
      return;
    }
    if (dispute.openedByUserId !== req.user.id) {
      res.status(403).json({ error: 'Only the party who opened this dispute can withdraw it.' });
      return;
    }
    if (!ACTIVE_DISPUTE_STATUSES.includes(dispute.status)) {
      res.status(409).json({ error: 'This dispute is already closed.' });
      return;
    }

    const now = new Date();
    const openerRole =
      dispute.contract.clientUserId === req.user.id ? RoleType.CLIENT : RoleType.FREELANCER;

    const updated = await prisma.$transaction(async (tx) => {
      const nextDispute = await tx.contractDispute.update({
        where: { id: dispute.id },
        data: {
          status: DisputeStatus.WITHDRAWN,
          resolutionNote: parsed.data.note || 'Withdrawn by dispute opener.',
          resolvedAt: now,
        },
        include: DISPUTE_INCLUDE,
      });

      await tx.contractMessage.create({
        data: {
          contractId: dispute.contractId,
          senderUserId: req.user.id,
          senderRole: openerRole,
          role: ContractMessageRole.SYSTEM,
          content: `Dispute withdrawn by opener${parsed.data.note ? `: ${parsed.data.note}` : '.'} Contract milestones are unlocked.`,
        },
      });

      return nextDispute;
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'dispute.withdrawn',
      entityType: 'ContractDispute',
      entityId: updated.id,
      metadata: { contractId: dispute.contractId },
      req,
    });

    await notifyProjectChatSafely(
      dispute.contract.conversationId,
      req.user.id,
      `Dispute "${dispute.title}" on "${dispute.contract.title}" was withdrawn. Milestone work may proceed.`,
    );

    publishToUsers(
      [dispute.contract.clientUserId, dispute.contract.freelancerUserId],
      'dispute_updated',
      {
        disputeId: updated.id,
        contractId: updated.contractId,
        status: updated.status,
      },
    );

    res.json({ dispute: formatDispute(updated, req.user.id) });
  } catch (err) {
    next(err);
  }
});

export default router;

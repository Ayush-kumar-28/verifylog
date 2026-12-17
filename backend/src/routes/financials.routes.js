import crypto from 'node:crypto';
import { Router } from 'express';
import {
  ContractMilestoneStatus,
  ContractStatus,
  DisputeStatus,
  EscrowTransactionStatus,
  EscrowTransactionType,
  RoleType,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { publishToUsers } from '../lib/chatEvents.js';
import { createAndBroadcastMessage } from '../lib/chatService.js';
import { buildEscrowReceiptPdfBuffer } from '../lib/pdfGenerator.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { computeRemainingHeldEscrow } from '../services/ai/disputeAgent.js';

const router = Router();

export function generateEscrowRefCode() {
  return `VL-PAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

router.get('/ledger', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const role = req.user.primaryRole;
    if (role !== RoleType.CLIENT && role !== RoleType.FREELANCER) {
      res.status(403).json({ error: 'Select a client or freelancer role first' });
      return;
    }

    const isClient = role === RoleType.CLIENT;
    const ownerWhere = isClient
      ? { clientUserId: userId }
      : { freelancerUserId: userId, status: { not: ContractStatus.DRAFT } };
    const txWhere = isClient
      ? { clientUserId: userId }
      : {
          freelancerUserId: userId,
          contract: { status: { not: ContractStatus.DRAFT } },
        };

    const [contracts, transactions] = await Promise.all([
      prisma.contract.findMany({
        where: ownerWhere,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          contractCode: true,
          title: true,
          status: true,
          totalAmount: true,
          currency: true,
          estimatedTimeline: true,
          escrowFundedAmount: true,
          escrowReleasedAmount: true,
          escrowRefundedAmount: true,
          escrowFundedAt: true,
          cancelledAt: true,
          cancellationReason: true,
          updatedAt: true,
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
          client: {
            select: {
              id: true,
              fullName: true,
              clientProfile: { select: { companyName: true } },
            },
          },
          freelancer: {
            select: {
              id: true,
              fullName: true,
              freelancerProfile: { select: { headline: true } },
            },
          },
          milestones: {
            orderBy: { orderIndex: 'asc' },
            select: {
              id: true,
              orderIndex: true,
              title: true,
              amount: true,
              status: true,
              approvedAt: true,
            },
          },
        },
      }),
      prisma.escrowTransaction.findMany({
        where: txWhere,
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          contract: { select: { id: true, contractCode: true, title: true } },
          milestone: { select: { id: true, orderIndex: true, title: true } },
          client: { select: { fullName: true } },
          freelancer: { select: { fullName: true } },
        },
      }),
    ]);

    const activeOrCompleted = contracts.filter(
      (c) =>
        c.status === ContractStatus.SIGNED_ACTIVE ||
        c.status === ContractStatus.COMPLETED,
    );

    const totalCommittedValue = activeOrCompleted.reduce((s, c) => s + c.totalAmount, 0);
    const escrowFundedTotal = contracts.reduce((s, c) => s + (c.escrowFundedAmount || 0), 0);
    const escrowReleasedTotal = contracts.reduce((s, c) => s + (c.escrowReleasedAmount || 0), 0);
    const escrowRefundedTotal = contracts.reduce((s, c) => s + (c.escrowRefundedAmount || 0), 0);
    const escrowHeldTotal = activeOrCompleted.reduce(
      (s, c) => s + computeRemainingHeldEscrow(c),
      0,
    );
    const pendingApprovalValue = contracts
      .filter((c) => c.status === ContractStatus.SIGNED_ACTIVE)
      .flatMap((c) => c.milestones ?? [])
      .filter((m) => m.status === ContractMilestoneStatus.SUBMITTED)
      .reduce((s, m) => s + m.amount, 0);

    const formattedContracts = contracts.map((c) => ({
      id: c.id,
      contractCode: c.contractCode,
      title: c.title,
      status: c.status,
      totalAmount: c.totalAmount,
      currency: c.currency,
      estimatedTimeline: c.estimatedTimeline,
      escrowFundedAmount: c.escrowFundedAmount,
      escrowReleasedAmount: c.escrowReleasedAmount,
      escrowRefundedAmount: c.escrowRefundedAmount ?? 0,
      escrowHeldAmount:
        c.status === ContractStatus.CANCELLED ? 0 : computeRemainingHeldEscrow(c),
      escrowFundedAt: c.escrowFundedAt,
      cancelledAt: c.cancelledAt ?? null,
      cancellationReason: c.cancellationReason ?? null,
      hasActiveDispute: (c.disputes ?? []).length > 0,
      counterpartyName: isClient
        ? c.freelancer?.fullName ?? 'VerifiedLog Freelancer'
        : c.client?.clientProfile?.companyName || c.client?.fullName || 'VerifiedLog Client',
      milestones: c.milestones,
      updatedAt: c.updatedAt,
    }));

    const formattedTransactions = transactions.map((tx) => ({
      id: tx.id,
      referenceCode: tx.referenceCode,
      contractId: tx.contractId,
      contractCode: tx.contract?.contractCode ?? '',
      contractTitle: tx.contract?.title ?? '',
      milestoneId: tx.milestoneId,
      milestoneOrderIndex: tx.milestone?.orderIndex ?? null,
      milestoneTitle: tx.milestone?.title ?? null,
      counterpartyName: isClient
        ? tx.freelancer?.fullName ?? 'Freelancer'
        : tx.client?.fullName ?? 'Client',
      type: tx.type,
      status: tx.status,
      amount: tx.amount,
      currency: tx.currency,
      note: tx.note ?? '',
      createdAt: tx.createdAt,
    }));

    res.json({
      summary: {
        totalCommittedValue,
        escrowFundedTotal,
        escrowReleasedTotal,
        escrowRefundedTotal,
        escrowHeldTotal,
        pendingApprovalValue,
        transactionCount: formattedTransactions.length,
      },
      contracts: formattedContracts,
      transactions: formattedTransactions,
    });
  } catch (err) {
    console.error('[Financials] GET /ledger failed:', err);
    res.status(500).json({ error: 'Failed to load financial escrow ledger' });
  }
});

router.post(
  '/contracts/:contractId/fund',
  requireAuth,
  requireRole(RoleType.CLIENT),
  async (req, res) => {
    try {
      const contract = await prisma.contract.findUnique({
        where: { id: req.params.contractId },
        select: {
          id: true,
          contractCode: true,
          title: true,
          status: true,
          totalAmount: true,
          currency: true,
          escrowFundedAmount: true,
          escrowReleasedAmount: true,
          clientUserId: true,
          freelancerUserId: true,
          conversationId: true,
        },
      });

      if (!contract) {
        res.status(404).json({ error: 'Contract not found' });
        return;
      }

      if (contract.clientUserId !== req.user.id) {
        res.status(403).json({ error: 'Only the contract client can fund escrow' });
        return;
      }

      if (contract.status !== ContractStatus.SIGNED_ACTIVE) {
        res.status(400).json({
          error: 'Escrow can only be funded after the contract is dual-signed and active.',
        });
        return;
      }

      const activeDispute = await prisma.contractDispute.findFirst({
        where: {
          contractId: contract.id,
          status: {
            in: [
              DisputeStatus.OPEN,
              DisputeStatus.UNDER_REVIEW,
              DisputeStatus.PROPOSAL_PENDING,
            ],
          },
        },
        select: { id: true },
      });
      if (activeDispute) {
        res.status(409).json({
          error: 'Escrow cannot be funded while an active dispute is open on this contract.',
        });
        return;
      }

      if (contract.escrowReleasedAmount > 0) {
        res.status(400).json({
          error:
            contract.escrowReleasedAmount >= contract.totalAmount
              ? 'All contract milestones have already been approved and released.'
              : 'Escrow funding is only available before direct milestone payouts begin.',
        });
        return;
      }

      const transaction = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Contract" WHERE id = ${contract.id} FOR UPDATE`;

        const activeDisputeInTx = await tx.contractDispute.findFirst({
          where: {
            contractId: contract.id,
            status: {
              in: [
                DisputeStatus.OPEN,
                DisputeStatus.UNDER_REVIEW,
                DisputeStatus.PROPOSAL_PENDING,
              ],
            },
          },
          select: { id: true },
        });
        if (activeDisputeInTx) {
          throw Object.assign(
            new Error('Escrow cannot be funded while an active dispute is open on this contract.'),
            { status: 409 },
          );
        }

        const updated = await tx.contract.updateMany({
          where: {
            id: contract.id,
            clientUserId: req.user.id,
            status: ContractStatus.SIGNED_ACTIVE,
            escrowFundedAmount: 0,
            escrowReleasedAmount: 0,
          },
          data: {
            escrowFundedAmount: contract.totalAmount,
            escrowFundedAt: new Date(),
          },
        });

        if (updated.count === 0) {
          throw Object.assign(new Error('Escrow has already been funded for this contract.'), {
            status: 409,
          });
        }

        return tx.escrowTransaction.create({
          data: {
            referenceCode: generateEscrowRefCode(),
            contractId: contract.id,
            clientUserId: contract.clientUserId,
            freelancerUserId: contract.freelancerUserId,
            type: EscrowTransactionType.CONTRACT_FUNDED,
            status: EscrowTransactionStatus.HELD,
            amount: contract.totalAmount,
            currency: contract.currency,
            note: `Full milestone escrow funded for "${contract.title}" (${contract.contractCode}).`,
          },
        });
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        action: 'escrow.funded',
        entityType: 'Contract',
        entityId: contract.id,
        metadata: {
          referenceCode: transaction.referenceCode,
          amount: contract.totalAmount,
          currency: contract.currency,
        },
        req,
      });

      if (contract.conversationId) {
        await createAndBroadcastMessage({
          conversationId: contract.conversationId,
          senderUserId: req.user.id,
          content: `[Escrow Funded] Client funded ${contract.currency} ${contract.totalAmount.toLocaleString('en-US')} into contract escrow (${transaction.referenceCode}).`,
        }).catch(() => {});
      }

      publishToUsers([contract.clientUserId, contract.freelancerUserId], 'escrow_updated', {
        contractId: contract.id,
        typeName: EscrowTransactionType.CONTRACT_FUNDED,
        amount: contract.totalAmount,
      });

      res.status(201).json({
        transaction,
        escrowFundedAmount: contract.totalAmount,
      });
    } catch (err) {
      if (err?.status === 409) {
        res.status(409).json({ error: err.message });
        return;
      }
      console.error('[Financials] POST /contracts/:contractId/fund failed:', err);
      res.status(500).json({ error: 'Failed to fund contract escrow' });
    }
  },
);

router.get('/contracts/:contractId/receipt.pdf', requireAuth, async (req, res, next) => {
  try {
    const contract = await prisma.contract.findUnique({
      where: { id: req.params.contractId },
      include: {
        client: { select: { id: true, fullName: true } },
        freelancer: { select: { id: true, fullName: true } },
      },
    });
    if (!contract) {
      res.status(404).json({ error: 'Contract not found' });
      return;
    }

    const isClient = contract.clientUserId === req.user.id;
    const isFreelancer = contract.freelancerUserId === req.user.id;
    if (!isClient && !isFreelancer) {
      res.status(403).json({ error: 'You do not have access to this escrow receipt' });
      return;
    }
    if (isFreelancer && contract.status === ContractStatus.DRAFT) {
      res.status(403).json({ error: 'Contract draft has not been sent yet' });
      return;
    }

    const transactions = await prisma.escrowTransaction.findMany({
      where: { contractId: contract.id },
      orderBy: { createdAt: 'asc' },
    });

    const pdfBuffer = await buildEscrowReceiptPdfBuffer({ contract, transactions });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="verifylog-escrow-receipt-${contract.contractCode}.pdf"`,
    );
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
});

export default router;

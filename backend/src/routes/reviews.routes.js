import { Router } from 'express';
import { z } from 'zod';
import { ContractStatus, RoleType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { publishToUsers } from '../lib/chatEvents.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const ratingField = z.number().int().min(1).max(5);

const createReviewSchema = z.object({
  contractId: z.string().min(1, 'contractId is required'),
  rating: ratingField,
  communicationRating: ratingField,
  qualityRating: ratingField,
  timelinessRating: ratingField,
  comment: z
    .string()
    .trim()
    .min(10, 'Review comment must be at least 10 characters.')
    .max(2000),
});

router.get('/pending', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const role = req.user.primaryRole;
    if (role !== RoleType.CLIENT && role !== RoleType.FREELANCER) {
      res.status(403).json({ error: 'Select a client or freelancer role first' });
      return;
    }

    const isClient = role === RoleType.CLIENT;
    const contracts = await prisma.contract.findMany({
      where: {
        status: ContractStatus.COMPLETED,
        ...(isClient ? { clientUserId: userId } : { freelancerUserId: userId }),
      },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        contractCode: true,
        title: true,
        totalAmount: true,
        currency: true,
        updatedAt: true,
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
        reviews: {
          include: {
            reviewer: { select: { id: true, fullName: true } },
          },
        },
      },
    });

    const items = contracts.map((c) => {
      const myReview = c.reviews.find((r) => r.reviewerUserId === userId) ?? null;
      const counterpartyReview = c.reviews.find((r) => r.reviewerUserId !== userId) ?? null;
      return {
        contractId: c.id,
        contractCode: c.contractCode,
        projectTitle: c.title,
        totalAmount: c.totalAmount,
        currency: c.currency,
        completedAt: c.updatedAt,
        counterpartyUserId: isClient ? c.freelancer.id : c.client.id,
        counterpartyName: isClient
          ? c.freelancer.fullName
          : c.client.clientProfile?.companyName || c.client.fullName,
        myReview,
        counterpartyReview,
      };
    });

    res.json({ items });
  } catch (err) {
    console.error('[Reviews] GET /pending failed:', err);
    res.status(500).json({ error: 'Failed to load completed project reviews' });
  }
});

router.get('/freelancer/:freelancerUserId', requireAuth, async (req, res) => {
  try {
    const freelancerUserId = req.params.freelancerUserId;
    const [profile, reviews] = await Promise.all([
      prisma.freelancerProfile.findUnique({
        where: { userId: freelancerUserId },
        select: {
          ratingAvg: true,
          reviewCount: true,
          completedProjectsCount: true,
        },
      }),
      prisma.projectReview.findMany({
        where: { revieweeUserId: freelancerUserId },
        orderBy: { createdAt: 'desc' },
        include: {
          reviewer: {
            select: {
              id: true,
              fullName: true,
              clientProfile: { select: { companyName: true } },
            },
          },
          contract: {
            select: {
              contractCode: true,
              title: true,
              totalAmount: true,
              currency: true,
            },
          },
        },
      }),
    ]);

    const count = reviews.length;
    const avg = (field) =>
      count > 0
        ? Number((reviews.reduce((sum, r) => sum + r[field], 0) / count).toFixed(2))
        : null;

    res.json({
      stats: {
        averageRating: profile?.ratingAvg ?? avg('rating'),
        communicationAvg: avg('communicationRating'),
        qualityAvg: avg('qualityRating'),
        timelinessAvg: avg('timelinessRating'),
        reviewCount: profile?.reviewCount ?? count,
        completedProjectsCount: profile?.completedProjectsCount ?? 0,
      },
      reviews: reviews.map((r) => ({
        id: r.id,
        contractId: r.contractId,
        contractCode: r.contract.contractCode,
        projectTitle: r.contract.title,
        totalAmount: r.contract.totalAmount,
        currency: r.contract.currency,
        reviewerName:
          r.reviewer.clientProfile?.companyName || r.reviewer.fullName || 'Verified Client',
        rating: r.rating,
        communicationRating: r.communicationRating,
        qualityRating: r.qualityRating,
        timelinessRating: r.timelinessRating,
        comment: r.comment,
        verifiedCompleted: r.verifiedCompleted,
        createdAt: r.createdAt,
      })),
    });
  } catch (err) {
    console.error('[Reviews] GET /freelancer/:freelancerUserId failed:', err);
    res.status(500).json({ error: 'Failed to load freelancer reviews' });
  }
});

router.post('/', requireAuth, async (req, res) => {
  try {
    const parsed = createReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid review payload',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const userId = req.user.id;
    const role = req.user.primaryRole;
    if (role !== RoleType.CLIENT && role !== RoleType.FREELANCER) {
      res.status(403).json({ error: 'Select a client or freelancer role first' });
      return;
    }

    const {
      contractId,
      rating,
      communicationRating,
      qualityRating,
      timelinessRating,
      comment,
    } = parsed.data;

    const contract = await prisma.contract.findUnique({
      where: { id: contractId },
      select: {
        id: true,
        status: true,
        clientUserId: true,
        freelancerUserId: true,
      },
    });

    if (!contract) {
      res.status(404).json({ error: 'Contract not found' });
      return;
    }

    const isClientReviewer = role === RoleType.CLIENT && contract.clientUserId === userId;
    const isFreelancerReviewer =
      role === RoleType.FREELANCER && contract.freelancerUserId === userId;

    if (!isClientReviewer && !isFreelancerReviewer) {
      res.status(403).json({ error: 'Only participants of this contract can leave a review' });
      return;
    }

    if (contract.status !== ContractStatus.COMPLETED) {
      res.status(400).json({
        error: 'Verified reviews can only be submitted once all contract milestones are completed.',
      });
      return;
    }

    const revieweeUserId = isClientReviewer
      ? contract.freelancerUserId
      : contract.clientUserId;

    const createdReview = await prisma.$transaction(async (tx) => {
      const review = await tx.projectReview.create({
        data: {
          contractId: contract.id,
          reviewerUserId: userId,
          revieweeUserId,
          reviewerRole: role,
          rating,
          communicationRating,
          qualityRating,
          timelinessRating,
          comment,
          verifiedCompleted: true,
        },
      });

      if (isClientReviewer) {
        await tx.$queryRaw`SELECT id FROM "FreelancerProfile" WHERE "userId" = ${contract.freelancerUserId} FOR UPDATE`;

        const [agg, completedCount] = await Promise.all([
          tx.projectReview.aggregate({
            where: { revieweeUserId: contract.freelancerUserId },
            _avg: { rating: true },
            _count: { id: true },
          }),
          tx.contract.count({
            where: {
              freelancerUserId: contract.freelancerUserId,
              status: ContractStatus.COMPLETED,
            },
          }),
        ]);

        await tx.freelancerProfile.updateMany({
          where: { userId: contract.freelancerUserId },
          data: {
            ratingAvg:
              typeof agg._avg.rating === 'number'
                ? Number(agg._avg.rating.toFixed(2))
                : null,
            reviewCount: agg._count.id,
            completedProjectsCount: completedCount,
          },
        });
      }

      return review;
    });

    await recordAuditLog({
      actorUserId: userId,
      action: 'review.submitted',
      entityType: 'ProjectReview',
      entityId: createdReview.id,
      metadata: {
        contractId: contract.id,
        revieweeUserId,
        rating,
      },
      req,
    });

    publishToUsers([contract.clientUserId, contract.freelancerUserId], 'review_submitted', {
      contractId: contract.id,
      reviewerUserId: userId,
      revieweeUserId,
      rating,
    });

    res.status(201).json({ review: createdReview });
  } catch (err) {
    if (err?.code === 'P2002') {
      res.status(409).json({ error: 'You have already submitted a review for this contract.' });
      return;
    }
    console.error('[Reviews] POST / failed:', err);
    res.status(500).json({ error: 'Failed to submit project review' });
  }
});

export default router;

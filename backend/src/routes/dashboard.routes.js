import { Router } from 'express';
import {
  ContractMilestoneStatus,
  ContractStatus,
  DisputeStatus,
  EscrowTransactionStatus,
  EscrowTransactionType,
  IdeaStatus,
  MatchStatus,
  RoleType,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { buildDefaultFreelancerAvatarUrl, buildDefaultFreelancerCoverUrl } from '../lib/avatar.js';
import { getTotalTeamUnreadCount } from '../lib/chatService.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

export function summarizeFreelancerEarnings(releasedPayouts, now = new Date()) {
  const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const prevDate = new Date(currentYear, currentMonth - 1, 1);
  const prevYear = prevDate.getFullYear();
  const prevMonth = prevDate.getMonth();

  const bucketMap = new Map();
  const buckets = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const d = new Date(currentYear, currentMonth - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const entry = {
      monthKey: key,
      label: MONTH_LABELS[d.getMonth()],
      amount: 0,
    };
    buckets.push(entry);
    bucketMap.set(key, entry);
  }

  let totalEarned = 0;
  let earnedThisMonth = 0;
  let earnedLastMonth = 0;

  for (const tx of releasedPayouts) {
    const amount = Number(tx.amount) || 0;
    const created = new Date(tx.createdAt);
    if (Number.isNaN(created.getTime())) continue;
    totalEarned += amount;

    const y = created.getFullYear();
    const m = created.getMonth();
    if (y === currentYear && m === currentMonth) {
      earnedThisMonth += amount;
    } else if (y === prevYear && m === prevMonth) {
      earnedLastMonth += amount;
    }

    const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.amount += amount;
    }
  }

  return {
    totalEarned,
    earnedThisMonth,
    earnedLastMonth,
    monthlyEarnings: buckets,
  };
}

export function summarizeFreelancerReviews(reviews, profile, aggregate = null) {
  const aggCount = aggregate?._count?.id ?? 0;
  const count = aggCount > 0 ? aggCount : reviews.length;
  const avgField = (key) => {
    const aggVal = aggregate?._avg?.[key];
    if (typeof aggVal === 'number' && Number.isFinite(aggVal)) {
      return Number(aggVal.toFixed(1));
    }
    return reviews.length > 0
      ? Number((reviews.reduce((sum, r) => sum + (Number(r[key]) || 0), 0) / reviews.length).toFixed(1))
      : null;
  };

  return {
    ratingAvg: count > 0 ? avgField('rating') : profile?.ratingAvg ?? null,
    reviewCount: count > 0 ? count : profile?.reviewCount ?? 0,
    communicationAvg: avgField('communicationRating'),
    qualityAvg: avgField('qualityRating'),
    timelinessAvg: avgField('timelinessRating'),
    completedProjectsCount: profile?.completedProjectsCount ?? 0,
  };
}

function summarizeMilestones(contracts) {
  const counts = {
    PENDING: 0,
    IN_PROGRESS: 0,
    SUBMITTED: 0,
    APPROVED: 0,
  };
  const items = [];

  for (const contract of contracts) {
    if (contract.status === ContractStatus.CANCELLED) continue;
    const counterpartyName = contract.freelancer?.fullName ?? contract.client?.clientProfile?.companyName ?? contract.client?.fullName ?? 'Counterparty';
    for (const m of contract.milestones ?? []) {
      if (counts[m.status] !== undefined) {
        counts[m.status] += 1;
      }
      items.push({
        id: m.id,
        contractId: contract.id,
        contractCode: contract.contractCode,
        contractTitle: contract.title,
        contractStatus: contract.status,
        projectTitle: contract.ideaSession?.title ?? contract.title,
        counterpartyName,
        orderIndex: m.orderIndex,
        title: m.title,
        description: m.description,
        deliverables: m.deliverables ?? [],
        acceptanceCriteria: m.acceptanceCriteria ?? [],
        amount: m.amount,
        currency: contract.currency,
        estimatedDuration: m.estimatedDuration,
        status: m.status,
        latestAiScore: m.latestAiScore ?? null,
        latestAiVerdict: m.latestAiVerdict ?? null,
        submittedAt: m.submittedAt ?? null,
        approvedAt: m.approvedAt ?? null,
      });
    }
  }

  return {
    counts,
    totalMilestones: items.length,
    items: items.slice(0, 30),
  };
}

function formatContractOverviewRow(contract, viewerRole) {
  const isClientViewer = viewerRole === RoleType.CLIENT;
  const counterpartyName = isClientViewer
    ? contract.freelancer?.fullName ?? 'VerifiedLog Freelancer'
    : contract.client?.clientProfile?.companyName ||
      contract.client?.fullName ||
      'VerifiedLog Client';
  const counterpartySubtitle = isClientViewer
    ? contract.freelancer?.freelancerProfile?.headline ?? 'Freelancer'
    : contract.client?.fullName ?? 'Client';
  const counterpartyAvatarUrl = isClientViewer
    ? contract.freelancer?.freelancerProfile?.avatarUrl ||
      (contract.freelancer?.id
        ? buildDefaultFreelancerAvatarUrl(contract.freelancer.id)
        : null)
    : null;

  return {
    id: contract.id,
    contractCode: contract.contractCode,
    title: contract.title,
    projectTitle: contract.ideaSession?.title ?? contract.title,
    status: contract.status,
    totalAmount: contract.totalAmount,
    currency: contract.currency,
    estimatedTimeline: contract.estimatedTimeline,
    conversationId: contract.conversationId ?? null,
    counterpartyName,
    counterpartySubtitle,
    counterpartyAvatarUrl,
    milestoneCount: contract.milestones?.length ?? 0,
    clientSignedAt: contract.clientSignedAt,
    freelancerSignedAt: contract.freelancerSignedAt,
    updatedAt: contract.updatedAt,
  };
}

router.get('/client', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [
      profile,
      recentAuditLogs,
      totalFreelancers,
      ideaSessions,
      clientMatches,
      clientContracts,
      unreadDirectMessagesCount,
      unreadTeamMessagesCount,
      openDisputesCount,
    ] = await Promise.all([
      prisma.clientProfile.findUnique({ where: { userId } }),
      prisma.auditLog.findMany({
        where: { actorUserId: userId },
        orderBy: { createdAt: 'desc' },
        take: 12,
        select: { id: true, action: true, entityType: true, createdAt: true },
      }),
      prisma.freelancerProfile.count({
        where: {
          isCompleted: true,
          user: { isActive: true },
        },
      }),
      prisma.ideaSession.findMany({
        where: {
          clientUserId: userId,
          status: { not: IdeaStatus.ARCHIVED },
        },
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          title: true,
          status: true,
          structuredBrief: true,
          approvedBrief: true,
          projectMemory: true,
          updatedAt: true,
          _count: { select: { freelancerMatches: true } },
        },
      }),
      prisma.freelancerMatch.findMany({
        where: {
          ideaSession: {
            clientUserId: userId,
            status: { not: IdeaStatus.ARCHIVED },
          },
          status: { not: MatchStatus.DISMISSED },
        },
        select: {
          id: true,
          status: true,
          matchScore: true,
        },
      }),
      prisma.contract.findMany({
        where: { clientUserId: userId },
        orderBy: { updatedAt: 'desc' },
        include: {
          ideaSession: { select: { id: true, title: true } },
          freelancer: {
            select: {
              id: true,
              fullName: true,
              freelancerProfile: { select: { headline: true, avatarUrl: true } },
            },
          },
          milestones: {
            orderBy: { orderIndex: 'asc' },
            select: {
              id: true,
              orderIndex: true,
              title: true,
              description: true,
              deliverables: true,
              acceptanceCriteria: true,
              amount: true,
              estimatedDuration: true,
              status: true,
              latestAiScore: true,
              latestAiVerdict: true,
              submittedAt: true,
              approvedAt: true,
            },
          },
        },
      }),
      prisma.chatMessage.count({
        where: {
          senderUserId: { not: userId },
          readAt: null,
          conversation: {
            clientUserId: userId,
            freelancerMatch: { status: MatchStatus.ACCEPTED },
          },
        },
      }),
      getTotalTeamUnreadCount(userId),
      prisma.contractDispute.count({
        where: {
          status: {
            in: [
              DisputeStatus.OPEN,
              DisputeStatus.UNDER_REVIEW,
              DisputeStatus.PROPOSAL_PENDING,
            ],
          },
          contract: { clientUserId: userId },
        },
      }),
    ]);

    const unreadMessagesCount = unreadDirectMessagesCount + unreadTeamMessagesCount;

    const activeProjectsCount = clientContracts.filter(
      (c) => c.status === ContractStatus.SIGNED_ACTIVE,
    ).length;
    const pendingAgreementsCount = clientContracts.filter((c) =>
      [
        ContractStatus.DRAFT,
        ContractStatus.SENT_FOR_REVIEW,
        ContractStatus.CHANGES_REQUESTED,
      ].includes(c.status),
    ).length;

    const milestoneSummary = summarizeMilestones(clientContracts);

    const committedContractValue = clientContracts
      .filter(
        (c) =>
          c.status === ContractStatus.SIGNED_ACTIVE ||
          c.status === ContractStatus.COMPLETED,
      )
      .reduce((sum, c) => sum + c.totalAmount, 0);

    const pipelineContractValue = clientContracts
      .filter((c) =>
        [
          ContractStatus.DRAFT,
          ContractStatus.SENT_FOR_REVIEW,
          ContractStatus.CHANGES_REQUESTED,
        ].includes(c.status),
      )
      .reduce((sum, c) => sum + c.totalAmount, 0);

    const contractStatusCounts = {
      DRAFT: clientContracts.filter((c) => c.status === ContractStatus.DRAFT).length,
      SENT_FOR_REVIEW: clientContracts.filter(
        (c) => c.status === ContractStatus.SENT_FOR_REVIEW,
      ).length,
      CHANGES_REQUESTED: clientContracts.filter(
        (c) => c.status === ContractStatus.CHANGES_REQUESTED,
      ).length,
      SIGNED_ACTIVE: activeProjectsCount,
      COMPLETED: clientContracts.filter((c) => c.status === ContractStatus.COMPLETED).length,
      CANCELLED: clientContracts.filter((c) => c.status === ContractStatus.CANCELLED).length,
    };

    const contractValueByStatus = {
      SIGNED_ACTIVE: clientContracts
        .filter((c) => c.status === ContractStatus.SIGNED_ACTIVE)
        .reduce((s, c) => s + c.totalAmount, 0),
      SENT_FOR_REVIEW: clientContracts
        .filter((c) => c.status === ContractStatus.SENT_FOR_REVIEW)
        .reduce((s, c) => s + c.totalAmount, 0),
      CHANGES_REQUESTED: clientContracts
        .filter((c) => c.status === ContractStatus.CHANGES_REQUESTED)
        .reduce((s, c) => s + c.totalAmount, 0),
      DRAFT: clientContracts
        .filter((c) => c.status === ContractStatus.DRAFT)
        .reduce((s, c) => s + c.totalAmount, 0),
      COMPLETED: clientContracts
        .filter((c) => c.status === ContractStatus.COMPLETED)
        .reduce((s, c) => s + c.totalAmount, 0),
      CANCELLED: clientContracts
        .filter((c) => c.status === ContractStatus.CANCELLED)
        .reduce((s, c) => s + c.totalAmount, 0),
    };

    const ideaStatusCounts = {
      IN_DISCOVERY: ideaSessions.filter((s) => s.status === IdeaStatus.IN_DISCOVERY).length,
      BRIEF_READY: ideaSessions.filter((s) => s.status === IdeaStatus.BRIEF_READY).length,
      APPROVED: ideaSessions.filter(
        (s) =>
          s.status === IdeaStatus.APPROVED ||
          s.status === IdeaStatus.READY_FOR_MATCHING,
      ).length,
    };

    const clarityScores = ideaSessions
      .map((s) => s.approvedBrief?.clarityScore ?? s.structuredBrief?.clarityScore)
      .filter((n) => typeof n === 'number' && Number.isFinite(n));
    const averageClarityScore =
      clarityScores.length > 0
        ? Math.round(clarityScores.reduce((a, b) => a + b, 0) / clarityScores.length)
        : null;

    const averageMatchScore =
      clientMatches.length > 0
        ? Math.round(
            clientMatches.reduce((a, m) => a + m.matchScore, 0) / clientMatches.length,
          )
        : null;

    const shortlistedCount = clientMatches.filter(
      (m) => m.status === MatchStatus.SHORTLISTED,
    ).length;
    const invitedCount = clientMatches.filter((m) => m.status === MatchStatus.INVITED).length;
    const acceptedCount = clientMatches.filter(
      (m) => m.status === MatchStatus.ACCEPTED,
    ).length;

    const recentIdeas = ideaSessions.slice(0, 5).map((s) => {
      const brief = s.approvedBrief ?? s.structuredBrief ?? {};
      const memory = s.projectMemory ?? {};
      return {
        id: s.id,
        title: brief.projectTitle ?? s.title,
        status: s.status,
        clarityScore: typeof brief.clarityScore === 'number' ? brief.clarityScore : null,
        platforms: Array.isArray(brief.platforms)
          ? brief.platforms
          : Array.isArray(memory.platforms)
            ? memory.platforms
            : ['website'],
        matchesCount: s._count?.freelancerMatches ?? 0,
        updatedAt: s.updatedAt,
      };
    });

    res.json({
      role: RoleType.CLIENT,
      profileCompleted: Boolean(profile?.isCompleted),
      profile,
      stats: {
        totalFreelancers,
        activeProjects: activeProjectsCount,
        pendingAgreements: pendingAgreementsCount,
        milestonesAwaitingReview: milestoneSummary.counts[ContractMilestoneStatus.SUBMITTED],
        totalIdeas: ideaSessions.length,
        approvedIdeas: ideaStatusCounts.APPROVED,
        shortlistedCount,
        invitedCount,
        acceptedCount,
        unreadMessages: unreadMessagesCount,
        openDisputes: openDisputesCount,
      },
      overview: {
        committedContractValue,
        pipelineContractValue,
        totalMilestones: milestoneSummary.totalMilestones,
        milestoneStatusCounts: milestoneSummary.counts,
        ideaStatusCounts,
        contractStatusCounts,
        contractValueByStatus,
        averageClarityScore,
        averageMatchScore,
        recentIdeas,
        contractRows: clientContracts
          .slice(0, 10)
          .map((c) => formatContractOverviewRow(c, RoleType.CLIENT)),
        milestones: milestoneSummary.items,
      },
      recentActivity: recentAuditLogs,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/freelancer', requireAuth, requireRole(RoleType.FREELANCER), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [
      profile,
      recentAuditLogs,
      freelancerMatches,
      freelancerContracts,
      unreadDirectMessagesCount,
      unreadTeamMessagesCount,
      openDisputesCount,
      releasedPayouts,
      receivedReviews,
      reviewAggregate,
    ] = await Promise.all([
      prisma.freelancerProfile.findUnique({ where: { userId } }),
      prisma.auditLog.findMany({
        where: { actorUserId: userId },
        orderBy: { createdAt: 'desc' },
        take: 12,
        select: { id: true, action: true, entityType: true, createdAt: true },
      }),
      prisma.freelancerMatch.findMany({
        where: {
          freelancerUserId: userId,
          status: { not: MatchStatus.DISMISSED },
        },
        select: {
          id: true,
          status: true,
          matchScore: true,
        },
      }),
      prisma.contract.findMany({
        where: {
          freelancerUserId: userId,
          status: { not: ContractStatus.DRAFT },
        },
        orderBy: { updatedAt: 'desc' },
        include: {
          ideaSession: { select: { id: true, title: true } },
          client: {
            select: {
              id: true,
              fullName: true,
              clientProfile: { select: { companyName: true } },
            },
          },
          milestones: {
            orderBy: { orderIndex: 'asc' },
            select: {
              id: true,
              orderIndex: true,
              title: true,
              description: true,
              deliverables: true,
              acceptanceCriteria: true,
              amount: true,
              estimatedDuration: true,
              status: true,
              latestAiScore: true,
              latestAiVerdict: true,
              submittedAt: true,
              approvedAt: true,
            },
          },
        },
      }),
      prisma.chatMessage.count({
        where: {
          senderUserId: { not: userId },
          readAt: null,
          conversation: {
            freelancerUserId: userId,
            freelancerMatch: { status: MatchStatus.ACCEPTED },
          },
        },
      }),
      getTotalTeamUnreadCount(userId),
      prisma.contractDispute.count({
        where: {
          status: {
            in: [
              DisputeStatus.OPEN,
              DisputeStatus.UNDER_REVIEW,
              DisputeStatus.PROPOSAL_PENDING,
            ],
          },
          contract: { freelancerUserId: userId },
        },
      }),
      prisma.escrowTransaction.findMany({
        where: {
          freelancerUserId: userId,
          type: EscrowTransactionType.MILESTONE_RELEASED,
          status: EscrowTransactionStatus.RELEASED,
        },
        orderBy: { createdAt: 'desc' },
        select: { amount: true, currency: true, createdAt: true },
      }),
      prisma.projectReview.findMany({
        where: { revieweeUserId: userId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          reviewer: {
            select: {
              id: true,
              fullName: true,
              clientProfile: { select: { companyName: true } },
            },
          },
          contract: {
            select: { id: true, contractCode: true, title: true },
          },
        },
      }),
      prisma.projectReview.aggregate({
        where: { revieweeUserId: userId },
        _avg: {
          rating: true,
          communicationRating: true,
          qualityRating: true,
          timelinessRating: true,
        },
        _count: { id: true },
      }),
    ]);

    const unreadMessagesCount = unreadDirectMessagesCount + unreadTeamMessagesCount;

    const activeContracts = freelancerContracts.filter(
      (c) => c.status === ContractStatus.SIGNED_ACTIVE,
    );
    const activeMilestonesCount = activeContracts.reduce(
      (sum, c) =>
        sum +
        (c.milestones ?? []).filter(
          (m) =>
            m.status === ContractMilestoneStatus.PENDING ||
            m.status === ContractMilestoneStatus.IN_PROGRESS,
        ).length,
      0,
    );

    const milestoneSummary = summarizeMilestones(freelancerContracts);

    const activeContractValue = freelancerContracts
      .filter(
        (c) =>
          c.status === ContractStatus.SIGNED_ACTIVE ||
          c.status === ContractStatus.COMPLETED,
      )
      .reduce((sum, c) => sum + c.totalAmount, 0);

    const escrowHeldBalance = activeContracts.reduce(
      (sum, c) =>
        sum +
        Math.max(
          0,
          (c.escrowFundedAmount || 0) -
            (c.escrowReleasedAmount || 0) -
            (c.escrowRefundedAmount || 0),
        ),
      0,
    );

    const pendingApprovalEarnings = activeContracts.reduce(
      (sum, c) =>
        sum +
        (c.milestones ?? [])
          .filter((m) => m.status === ContractMilestoneStatus.SUBMITTED)
          .reduce((mSum, m) => mSum + m.amount, 0),
      0,
    );

    const earningsSummary = summarizeFreelancerEarnings(releasedPayouts);
    const reviewStats = summarizeFreelancerReviews(receivedReviews, profile, reviewAggregate);
    const formattedReviews = receivedReviews.map((r) => ({
      id: r.id,
      contractId: r.contractId,
      contractCode: r.contract?.contractCode ?? '',
      contractTitle: r.contract?.title ?? '',
      reviewerName: r.reviewer?.clientProfile?.companyName || r.reviewer?.fullName || 'Client',
      rating: r.rating,
      communicationRating: r.communicationRating,
      qualityRating: r.qualityRating,
      timelinessRating: r.timelinessRating,
      comment: r.comment,
      createdAt: r.createdAt,
    }));

    const pendingReviewValue = freelancerContracts
      .filter(
        (c) =>
          c.status === ContractStatus.SENT_FOR_REVIEW ||
          c.status === ContractStatus.CHANGES_REQUESTED,
      )
      .reduce((sum, c) => sum + c.totalAmount, 0);

    const matchStatusCounts = {
      SUGGESTED: freelancerMatches.filter((m) => m.status === MatchStatus.SUGGESTED).length,
      SHORTLISTED: freelancerMatches.filter(
        (m) => m.status === MatchStatus.SHORTLISTED,
      ).length,
      INVITED: freelancerMatches.filter((m) => m.status === MatchStatus.INVITED).length,
      ACCEPTED: freelancerMatches.filter((m) => m.status === MatchStatus.ACCEPTED).length,
      DECLINED: freelancerMatches.filter((m) => m.status === MatchStatus.DECLINED).length,
    };

    const contractStatusCounts = {
      SENT_FOR_REVIEW: freelancerContracts.filter(
        (c) => c.status === ContractStatus.SENT_FOR_REVIEW,
      ).length,
      CHANGES_REQUESTED: freelancerContracts.filter(
        (c) => c.status === ContractStatus.CHANGES_REQUESTED,
      ).length,
      SIGNED_ACTIVE: activeContracts.length,
      COMPLETED: freelancerContracts.filter((c) => c.status === ContractStatus.COMPLETED).length,
      CANCELLED: freelancerContracts.filter((c) => c.status === ContractStatus.CANCELLED).length,
    };

    const contractValueByStatus = {
      SIGNED_ACTIVE: freelancerContracts
        .filter((c) => c.status === ContractStatus.SIGNED_ACTIVE)
        .reduce((s, c) => s + c.totalAmount, 0),
      SENT_FOR_REVIEW: freelancerContracts
        .filter((c) => c.status === ContractStatus.SENT_FOR_REVIEW)
        .reduce((s, c) => s + c.totalAmount, 0),
      CHANGES_REQUESTED: freelancerContracts
        .filter((c) => c.status === ContractStatus.CHANGES_REQUESTED)
        .reduce((s, c) => s + c.totalAmount, 0),
      COMPLETED: freelancerContracts
        .filter((c) => c.status === ContractStatus.COMPLETED)
        .reduce((s, c) => s + c.totalAmount, 0),
      CANCELLED: freelancerContracts
        .filter((c) => c.status === ContractStatus.CANCELLED)
        .reduce((s, c) => s + c.totalAmount, 0),
    };

    const averageMatchScore =
      freelancerMatches.length > 0
        ? Math.round(
            freelancerMatches.reduce((a, m) => a + m.matchScore, 0) /
              freelancerMatches.length,
          )
        : null;

    res.json({
      role: RoleType.FREELANCER,
      profileCompleted: Boolean(profile?.isCompleted),
      profile: profile
        ? {
            ...profile,
            avatarUrl: profile.avatarUrl || buildDefaultFreelancerAvatarUrl(userId),
            backgroundImageUrl:
              profile.backgroundImageUrl || buildDefaultFreelancerCoverUrl(userId),
          }
        : null,
      stats: {
        matchedJobs: freelancerMatches.length,
        activeApplications: activeContracts.length,
        activeMilestones: activeMilestonesCount,
        pendingInvitations: matchStatusCounts.INVITED,
        acceptedProjects: matchStatusCounts.ACCEPTED,
        pendingContracts:
          contractStatusCounts.SENT_FOR_REVIEW + contractStatusCounts.CHANGES_REQUESTED,
        unreadMessages: unreadMessagesCount,
        openDisputes: openDisputesCount,
        earnedThisMonth: earningsSummary.earnedThisMonth,
        totalEarned: earningsSummary.totalEarned,
        ratingAvg: reviewStats.ratingAvg,
        reviewCount: reviewStats.reviewCount,
      },
      overview: {
        activeContractValue,
        pendingReviewValue,
        earnedThisMonth: earningsSummary.earnedThisMonth,
        earnedLastMonth: earningsSummary.earnedLastMonth,
        totalEarned: earningsSummary.totalEarned,
        escrowHeldBalance,
        pendingApprovalEarnings,
        monthlyEarnings: earningsSummary.monthlyEarnings,
        reviewStats,
        reviews: formattedReviews,
        totalMilestones: milestoneSummary.totalMilestones,
        milestoneStatusCounts: milestoneSummary.counts,
        matchStatusCounts,
        contractStatusCounts,
        contractValueByStatus,
        averageMatchScore,
        contractRows: freelancerContracts
          .slice(0, 10)
          .map((c) => formatContractOverviewRow(c, RoleType.FREELANCER)),
        milestones: milestoneSummary.items,
      },
      recentActivity: recentAuditLogs,
    });
  } catch (err) {
    next(err);
  }
});

export default router;

import { Router } from 'express';
import { ContractMilestoneStatus, ContractStatus, MatchStatus, RoleType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { buildDefaultFreelancerAvatarUrl, buildDefaultFreelancerCoverUrl } from '../lib/avatar.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/client', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [profile, recentAuditLogs, totalFreelancers, activeProjectsCount, pendingAgreementsCount] =
      await Promise.all([
        prisma.clientProfile.findUnique({ where: { userId } }),
        prisma.auditLog.findMany({
          where: { actorUserId: userId },
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: { id: true, action: true, entityType: true, createdAt: true },
        }),
        prisma.freelancerProfile.count({
          where: {
            isCompleted: true,
            user: { isActive: true },
          },
        }),
        prisma.contract.count({
          where: {
            clientUserId: userId,
            status: ContractStatus.SIGNED_ACTIVE,
          },
        }),
        prisma.contract.count({
          where: {
            clientUserId: userId,
            status: {
              in: [
                ContractStatus.DRAFT,
                ContractStatus.SENT_FOR_REVIEW,
                ContractStatus.CHANGES_REQUESTED,
              ],
            },
          },
        }),
      ]);

    res.json({
      role: RoleType.CLIENT,
      profileCompleted: Boolean(profile?.isCompleted),
      profile,
      stats: {
        totalFreelancers,
        activeProjects: activeProjectsCount,
        pendingAgreements: pendingAgreementsCount,
        milestonesAwaitingReview: 0,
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
    const [profile, recentAuditLogs, matchedJobsCount, activeContractsCount, activeMilestonesCount] =
      await Promise.all([
        prisma.freelancerProfile.findUnique({ where: { userId } }),
        prisma.auditLog.findMany({
          where: { actorUserId: userId },
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: { id: true, action: true, entityType: true, createdAt: true },
        }),
        prisma.freelancerMatch.count({
          where: {
            freelancerUserId: userId,
            status: { not: MatchStatus.DISMISSED },
          },
        }),
        prisma.contract.count({
          where: {
            freelancerUserId: userId,
            status: ContractStatus.SIGNED_ACTIVE,
          },
        }),
        prisma.contractMilestone.count({
          where: {
            contract: {
              freelancerUserId: userId,
              status: ContractStatus.SIGNED_ACTIVE,
            },
            status: {
              in: [ContractMilestoneStatus.PENDING, ContractMilestoneStatus.IN_PROGRESS],
            },
          },
        }),
      ]);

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
        matchedJobs: matchedJobsCount,
        activeApplications: activeContractsCount,
        activeMilestones: activeMilestonesCount,
      },
      recentActivity: recentAuditLogs,
    });
  } catch (err) {
    next(err);
  }
});

export default router;

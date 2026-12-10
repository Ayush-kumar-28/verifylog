import { Router } from 'express';
import { MatchStatus, RoleType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { buildDefaultFreelancerAvatarUrl, buildDefaultFreelancerCoverUrl } from '../lib/avatar.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/client', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [profile, recentAuditLogs, totalFreelancers] = await Promise.all([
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
    ]);

    res.json({
      role: RoleType.CLIENT,
      profileCompleted: Boolean(profile?.isCompleted),
      profile,
      stats: {
        totalFreelancers,
        activeProjects: 0,
        pendingAgreements: 0,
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
    const [profile, recentAuditLogs, matchedJobsCount] = await Promise.all([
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
        activeApplications: 0,
        activeMilestones: 0,
      },
      recentActivity: recentAuditLogs,
    });
  } catch (err) {
    next(err);
  }
});

export default router;

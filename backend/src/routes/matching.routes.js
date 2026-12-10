import { Router } from 'express';
import { z } from 'zod';
import {
  AvailabilityStatus,
  IdeaStatus,
  MatchStatus,
  RoleType,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { buildDefaultFreelancerAvatarUrl, buildDefaultFreelancerCoverUrl } from '../lib/avatar.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { matchFreelancersForBrief } from '../services/ai/freelancerMatcher.js';

const router = Router();

const updateMatchStatusSchema = z.object({
  status: z.nativeEnum(MatchStatus),
});

function formatBriefSummary(session) {
  const brief = session.approvedBrief ?? session.structuredBrief ?? {};
  const memory = session.projectMemory ?? {};
  return {
    id: session.id,
    title: session.title,
    projectTitle: brief.projectTitle ?? session.title,
    summary: brief.summary ?? session.rawIdea,
    problemStatement: brief.problemStatement ?? null,
    platforms: Array.isArray(brief.platforms)
      ? brief.platforms
      : Array.isArray(memory.platforms)
        ? memory.platforms
        : ['website'],
    recommendedSkills: Array.isArray(brief.recommendedSkills) ? brief.recommendedSkills : [],
    coreFeatures: Array.isArray(brief.coreFeatures) ? brief.coreFeatures : [],
    clientTargetBudget:
      brief.clientTargetBudget ?? memory?.confirmedFacts?.budget ?? session.budgetHint ?? null,
    estimatedBudgetRange: brief.estimatedBudgetRange ?? null,
    estimatedTimeline: brief.estimatedTimeline ?? session.timelineHint ?? null,
    status: session.status,
    approvedAt: session.approvedAt,
    updatedAt: session.updatedAt,
    matchCount: session._count?.freelancerMatches ?? undefined,
    shortlistedCount: session.shortlistedCount,
    invitedCount: session.invitedCount,
  };
}

function formatDirectoryFreelancer(profile) {
  return {
    id: profile.id,
    userId: profile.userId,
    fullName: profile.user?.fullName ?? 'VerifiedLog Freelancer',
    headline: profile.headline,
    bio: profile.bio,
    skills: profile.skills ?? [],
    experienceYears: profile.experienceYears,
    hourlyRateMin: profile.hourlyRateMin,
    hourlyRateMax: profile.hourlyRateMax,
    currency: profile.currency ?? 'USD',
    availabilityStatus: profile.availabilityStatus,
    weeklyHours: profile.weeklyHours,
    portfolioUrl: profile.portfolioUrl,
    githubUsername: profile.githubUsername,
    githubUrl: profile.githubUrl,
    avatarUrl: profile.avatarUrl || buildDefaultFreelancerAvatarUrl(profile.userId),
    backgroundImageUrl:
      profile.backgroundImageUrl || buildDefaultFreelancerCoverUrl(profile.userId),
    location: profile.location,
    isCompleted: profile.isCompleted,
    updatedAt: profile.updatedAt,
  };
}

function formatMatchRecord(match) {
  return {
    id: match.id,
    ideaSessionId: match.ideaSessionId,
    freelancerProfileId: match.freelancerProfileId,
    freelancerUserId: match.freelancerUserId,
    matchScore: match.matchScore,
    skillScore: match.skillScore,
    rateFitScore: match.rateFitScore,
    availabilityScore: match.availabilityScore,
    matchedSkills: match.matchedSkills ?? [],
    missingSkills: match.missingSkills ?? [],
    explanation: match.explanation,
    fitHighlights: match.fitHighlights ?? [],
    rateFitSummary: match.rateFitSummary,
    availabilitySummary: match.availabilitySummary,
    aiProvider: match.aiProvider,
    status: match.status,
    updatedAt: match.updatedAt,
    freelancer: match.freelancerProfile
      ? formatDirectoryFreelancer({
          ...match.freelancerProfile,
          user: match.freelancerUser ?? match.freelancerProfile.user,
        })
      : null,
  };
}

/**
 * Unfiltered directory of all active, completed freelancer profiles (with optional client-side filters).
 */
router.get('/freelancers', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const availability =
      typeof req.query.availability === 'string' ? req.query.availability.trim().toUpperCase() : 'ALL';
    const skillFilter = typeof req.query.skill === 'string' ? req.query.skill.trim().toLowerCase() : '';
    const maxRateParam = Number(req.query.maxRate);
    const maxRate = Number.isFinite(maxRateParam) && maxRateParam > 0 ? maxRateParam : null;

    const allProfiles = await prisma.freelancerProfile.findMany({
      where: {
        isCompleted: true,
        user: { isActive: true },
      },
      include: {
        user: { select: { id: true, fullName: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const skillCounts = new Map();
    for (const p of allProfiles) {
      for (const s of p.skills ?? []) {
        const clean = s.trim();
        if (clean) {
          skillCounts.set(clean, (skillCounts.get(clean) ?? 0) + 1);
        }
      }
    }
    const availableSkills = Array.from(skillCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name)
      .slice(0, 30);

    const filtered = allProfiles.filter((p) => {
      if (
        availability !== 'ALL' &&
        Object.values(AvailabilityStatus).includes(availability) &&
        p.availabilityStatus !== availability
      ) {
        return false;
      }

      if (skillFilter) {
        const hasSkill = (p.skills ?? []).some((s) => s.toLowerCase().includes(skillFilter));
        if (!hasSkill) return false;
      }

      if (maxRate !== null && (p.hourlyRateMin ?? 0) > maxRate) {
        return false;
      }

      if (search) {
        const haystack = [
          p.user?.fullName,
          p.headline,
          p.bio,
          p.location,
          ...(p.skills ?? []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(search)) return false;
      }

      return true;
    });

    res.json({
      freelancers: filtered.map(formatDirectoryFreelancer),
      totalCount: allProfiles.length,
      filteredCount: filtered.length,
      availableSkills,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Lists approved (and ready-for-matching) project briefs owned by the authenticated client.
 */
router.get('/sessions', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const sessions = await prisma.ideaSession.findMany({
      where: {
        clientUserId: req.user.id,
        status: { in: [IdeaStatus.APPROVED, IdeaStatus.READY_FOR_MATCHING] },
      },
      orderBy: [{ approvedAt: 'desc' }, { updatedAt: 'desc' }],
      include: {
        _count: { select: { freelancerMatches: true } },
        freelancerMatches: {
          where: { status: { in: [MatchStatus.SHORTLISTED, MatchStatus.INVITED] } },
          select: { status: true },
        },
      },
    });

    res.json({
      sessions: sessions.map((session) => {
        const shortlistedCount = session.freelancerMatches.filter(
          (m) => m.status === MatchStatus.SHORTLISTED,
        ).length;
        const invitedCount = session.freelancerMatches.filter(
          (m) => m.status === MatchStatus.INVITED,
        ).length;
        return formatBriefSummary({
          ...session,
          shortlistedCount,
          invitedCount,
        });
      }),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Returns a single approved brief summary and any saved AI freelancer matches.
 */
router.get('/sessions/:sessionId', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const session = await prisma.ideaSession.findUnique({
      where: { id: req.params.sessionId },
      include: {
        _count: { select: { freelancerMatches: true } },
      },
    });

    if (!session) {
      res.status(404).json({ error: 'Project brief session not found' });
      return;
    }
    if (session.clientUserId !== req.user.id) {
      res.status(403).json({ error: 'You do not have access to this project brief' });
      return;
    }

    const matches = await prisma.freelancerMatch.findMany({
      where: {
        ideaSessionId: session.id,
        status: { not: MatchStatus.DISMISSED },
      },
      orderBy: [{ matchScore: 'desc' }, { skillScore: 'desc' }],
      include: {
        freelancerProfile: true,
        freelancerUser: { select: { id: true, fullName: true } },
      },
    });

    res.json({
      session: formatBriefSummary(session),
      matches: matches.map(formatMatchRecord),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Runs the Phase 3 Freelancer Matching Agent on an approved brief and persists ranked matches.
 */
router.post('/sessions/:sessionId/run', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const clientUserId = req.user.id;
    const session = await prisma.ideaSession.findUnique({
      where: { id: req.params.sessionId },
    });

    if (!session) {
      res.status(404).json({ error: 'Project brief session not found' });
      return;
    }
    if (session.clientUserId !== clientUserId) {
      res.status(403).json({ error: 'You do not have access to this project brief' });
      return;
    }
    if (
      session.status !== IdeaStatus.APPROVED &&
      session.status !== IdeaStatus.READY_FOR_MATCHING
    ) {
      res.status(400).json({
        error: 'Approve the project brief in Idea Explain before running AI Freelancer Matching.',
      });
      return;
    }

    const candidates = await prisma.freelancerProfile.findMany({
      where: {
        isCompleted: true,
        user: { isActive: true },
      },
      include: {
        user: { select: { id: true, fullName: true } },
      },
    });

    const result = await matchFreelancersForBrief({ session, candidates });

    await prisma.$transaction(async (tx) => {
      const existing = await tx.freelancerMatch.findMany({
        where: { ideaSessionId: session.id },
        select: { id: true, freelancerProfileId: true, status: true },
      });
      const existingByProfileId = new Map(
        existing.map((e) => [e.freelancerProfileId, e]),
      );
      const nextIds = new Set(result.matches.map((m) => m.freelancerProfileId));

      const staleSuggestedIds = existing
        .filter((e) => e.status === MatchStatus.SUGGESTED && !nextIds.has(e.freelancerProfileId))
        .map((e) => e.id);

      if (staleSuggestedIds.length > 0) {
        await tx.freelancerMatch.deleteMany({
          where: { id: { in: staleSuggestedIds } },
        });
      }

      for (const match of result.matches) {
        const prior = existingByProfileId.get(match.freelancerProfileId);
        await tx.freelancerMatch.upsert({
          where: {
            ideaSessionId_freelancerProfileId: {
              ideaSessionId: session.id,
              freelancerProfileId: match.freelancerProfileId,
            },
          },
          create: {
            ideaSessionId: session.id,
            freelancerProfileId: match.freelancerProfileId,
            freelancerUserId: match.freelancerUserId,
            matchScore: match.matchScore,
            skillScore: match.skillScore,
            rateFitScore: match.rateFitScore,
            availabilityScore: match.availabilityScore,
            matchedSkills: match.matchedSkills,
            missingSkills: match.missingSkills,
            explanation: match.explanation,
            fitHighlights: match.fitHighlights,
            rateFitSummary: match.rateFitSummary,
            availabilitySummary: match.availabilitySummary,
            aiProvider: result.aiProvider,
            status: MatchStatus.SUGGESTED,
          },
          update: {
            matchScore: match.matchScore,
            skillScore: match.skillScore,
            rateFitScore: match.rateFitScore,
            availabilityScore: match.availabilityScore,
            matchedSkills: match.matchedSkills,
            missingSkills: match.missingSkills,
            explanation: match.explanation,
            fitHighlights: match.fitHighlights,
            rateFitSummary: match.rateFitSummary,
            availabilitySummary: match.availabilitySummary,
            aiProvider: result.aiProvider,
            status:
              prior?.status && prior.status !== MatchStatus.DISMISSED
                ? prior.status
                : MatchStatus.SUGGESTED,
          },
        });
      }
    });

    const savedMatches = await prisma.freelancerMatch.findMany({
      where: {
        ideaSessionId: session.id,
        status: { not: MatchStatus.DISMISSED },
      },
      orderBy: [{ matchScore: 'desc' }, { skillScore: 'desc' }],
      include: {
        freelancerProfile: true,
        freelancerUser: { select: { id: true, fullName: true } },
      },
    });

    await recordAuditLog({
      actorUserId: clientUserId,
      action: 'FREELANCER_MATCHING_RUN',
      entityType: 'IdeaSession',
      entityId: session.id,
      metadata: {
        aiProvider: result.aiProvider,
        totalEvaluated: result.totalEvaluated,
        matchesReturned: savedMatches.length,
      },
      req,
    });

    res.json({
      session: formatBriefSummary({
        ...session,
        _count: { freelancerMatches: savedMatches.length },
      }),
      matches: savedMatches.map(formatMatchRecord),
      aiProvider: result.aiProvider,
      totalEvaluated: result.totalEvaluated,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Updates client decision status on a matched freelancer (SHORTLISTED, INVITED, DISMISSED, SUGGESTED).
 */
router.patch('/matches/:matchId/status', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const parsed = updateMatchStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid match status' });
      return;
    }

    const existing = await prisma.freelancerMatch.findUnique({
      where: { id: req.params.matchId },
      include: { ideaSession: { select: { clientUserId: true } } },
    });

    if (!existing) {
      res.status(404).json({ error: 'Match record not found' });
      return;
    }
    if (existing.ideaSession.clientUserId !== req.user.id) {
      res.status(403).json({ error: 'You do not have access to this match' });
      return;
    }

    const updated = await prisma.freelancerMatch.update({
      where: { id: existing.id },
      data: { status: parsed.data.status },
      include: {
        freelancerProfile: true,
        freelancerUser: { select: { id: true, fullName: true } },
      },
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'FREELANCER_MATCH_STATUS_UPDATED',
      entityType: 'FreelancerMatch',
      entityId: updated.id,
      metadata: { status: updated.status, freelancerUserId: updated.freelancerUserId },
      req,
    });

    res.json({ match: formatMatchRecord(updated) });
  } catch (err) {
    next(err);
  }
});

/**
 * Freelancer endpoint: returns approved project briefs matched to the authenticated freelancer.
 */
router.get('/freelancer/jobs', requireAuth, requireRole(RoleType.FREELANCER), async (req, res, next) => {
  try {
    const matches = await prisma.freelancerMatch.findMany({
      where: {
        freelancerUserId: req.user.id,
        status: { not: MatchStatus.DISMISSED },
      },
      orderBy: [{ matchScore: 'desc' }, { updatedAt: 'desc' }],
      include: {
        ideaSession: {
          include: {
            client: {
              select: {
                fullName: true,
                clientProfile: { select: { companyName: true, clientType: true, country: true } },
              },
            },
          },
        },
      },
    });

    res.json({
      jobs: matches.map((m) => {
        const brief = m.ideaSession.approvedBrief ?? m.ideaSession.structuredBrief ?? {};
        return {
          matchId: m.id,
          status: m.status,
          matchScore: m.matchScore,
          matchedSkills: m.matchedSkills,
          missingSkills: m.missingSkills,
          explanation: m.explanation,
          rateFitSummary: m.rateFitSummary,
          updatedAt: m.updatedAt,
          project: {
            id: m.ideaSession.id,
            title: brief.projectTitle ?? m.ideaSession.title,
            summary: brief.summary ?? m.ideaSession.rawIdea,
            platforms: brief.platforms ?? ['website'],
            recommendedSkills: brief.recommendedSkills ?? [],
            clientTargetBudget: brief.clientTargetBudget ?? m.ideaSession.budgetHint ?? null,
            estimatedTimeline: brief.estimatedTimeline ?? m.ideaSession.timelineHint ?? null,
            clientName: m.ideaSession.client.fullName,
            companyName: m.ideaSession.client.clientProfile?.companyName ?? null,
          },
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

export default router;

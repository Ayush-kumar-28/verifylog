import { Router } from 'express';
import { z } from 'zod';
import {
  AvailabilityStatus,
  HiringMode,
  IdeaStatus,
  MatchStatus,
  RoleType,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { buildDefaultFreelancerAvatarUrl, buildDefaultFreelancerCoverUrl } from '../lib/avatar.js';
import { publishToUsers } from '../lib/chatEvents.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { matchFreelancersForBrief } from '../services/ai/freelancerMatcher.js';
import {
  normalizeTeamRoles,
  planProjectTeam,
  resolveBudgetNumeric,
} from '../services/ai/teamPlanner.js';

const router = Router();

const updateMatchStatusSchema = z.object({
  status: z.enum([
    MatchStatus.SUGGESTED,
    MatchStatus.SHORTLISTED,
    MatchStatus.INVITED,
    MatchStatus.DISMISSED,
  ]),
  teamRoleId: z.string().min(1).optional().nullable(),
});

const teamPlanRequestSchema = z.object({
  mode: z.enum(['AUTO', 'SINGLE', 'TEAM']).optional().default('AUTO'),
});

const saveTeamConfigSchema = z.object({
  hiringMode: z.nativeEnum(HiringMode),
  roles: z
    .array(
      z.object({
        id: z.string().min(1).optional(),
        title: z.string().trim().min(2).max(80),
        responsibilities: z.string().trim().max(600).optional().default(''),
        requiredSkills: z.array(z.string().trim().min(1)).max(12).optional().default([]),
        budgetSharePct: z.number().min(1).max(100),
        estimatedDuration: z.string().trim().max(60).optional().nullable(),
        headcount: z.number().int().min(1).max(5).optional().default(1),
      }),
    )
    .min(1)
    .max(6),
});

const inviteDirectorySchema = z.object({
  freelancerProfileId: z.string().min(1),
  teamRoleId: z.string().min(1).optional().nullable(),
  status: z.enum([MatchStatus.SHORTLISTED, MatchStatus.INVITED]).optional().default(MatchStatus.INVITED),
});

const runMatchingSchema = z.object({
  teamRoleId: z.string().min(1).optional().nullable(),
});

const respondInvitationSchema = z.object({
  action: z.enum(['ACCEPT', 'DECLINE']),
  proposedRate: z.number().int().min(1).max(10000000).optional().nullable(),
  proposalType: z.enum(['FIXED', 'HOURLY']).optional().nullable(),
  proposedTimeline: z.string().trim().max(100).optional().nullable(),
  proposalNote: z.string().trim().max(1200).optional().nullable(),
});

const assignMatchRoleSchema = z.object({
  teamRoleId: z.string().min(1).nullable(),
});

function extractProjectBriefFields(session) {
  const brief = session.approvedBrief ?? session.structuredBrief ?? {};
  const memory = session.projectMemory ?? {};
  return {
    projectTitle: brief.projectTitle ?? session.title,
    summary: brief.summary ?? session.rawIdea,
    problemStatement: brief.problemStatement ?? null,
    platforms: Array.isArray(brief.platforms)
      ? brief.platforms
      : Array.isArray(memory.platforms)
        ? memory.platforms
        : ['website'],
    targetUsers: Array.isArray(brief.targetUsers) ? brief.targetUsers : [],
    coreFeatures: Array.isArray(brief.coreFeatures) ? brief.coreFeatures : [],
    recommendedSkills: Array.isArray(brief.recommendedSkills) ? brief.recommendedSkills : [],
    suggestedMilestones: Array.isArray(brief.suggestedMilestones) ? brief.suggestedMilestones : [],
    clientTargetBudget:
      brief.clientTargetBudget ?? memory?.confirmedFacts?.budget ?? session.budgetHint ?? null,
    estimatedBudgetRange: brief.estimatedBudgetRange ?? null,
    estimatedTimeline: brief.estimatedTimeline ?? session.timelineHint ?? null,
    openQuestions: Array.isArray(brief.openQuestions) ? brief.openQuestions : [],
    clarityScore: typeof brief.clarityScore === 'number' ? brief.clarityScore : null,
    category: session.category ?? memory?.domain ?? null,
  };
}

function formatTeamRoleRecord(role, sessionMatches = []) {
  const roleMatches = sessionMatches.filter((m) => m.teamRoleId === role.id);
  const headcount = role.headcount ?? 1;
  const acceptedCount = roleMatches.filter((m) => m.status === MatchStatus.ACCEPTED).length;
  return {
    id: role.id,
    ideaSessionId: role.ideaSessionId,
    roleKey: role.roleKey,
    title: role.title,
    responsibilities: role.responsibilities,
    requiredSkills: role.requiredSkills ?? [],
    budgetSharePct: role.budgetSharePct,
    allocatedBudget: role.allocatedBudget ?? null,
    estimatedDuration: role.estimatedDuration ?? null,
    headcount,
    orderIndex: role.orderIndex,
    aiGenerated: role.aiGenerated,
    shortlistedCount: roleMatches.filter((m) => m.status === MatchStatus.SHORTLISTED).length,
    invitedCount: roleMatches.filter((m) => m.status === MatchStatus.INVITED).length,
    acceptedCount,
    openSeats: Math.max(0, headcount - acceptedCount),
  };
}

function resolveSessionTotalBudget(session) {
  const extracted = extractProjectBriefFields(session);
  const raw = extracted.clientTargetBudget ?? extracted.estimatedBudgetRange ?? null;
  return resolveBudgetNumeric(raw);
}

function formatBriefSummary(session) {
  const extracted = extractProjectBriefFields(session);
  const allMatches = session.allMatchesForRoles ?? session.freelancerMatches ?? [];
  return {
    id: session.id,
    title: session.title,
    projectTitle: extracted.projectTitle,
    summary: extracted.summary,
    problemStatement: extracted.problemStatement,
    platforms: extracted.platforms,
    recommendedSkills: extracted.recommendedSkills,
    coreFeatures: extracted.coreFeatures,
    clientTargetBudget: extracted.clientTargetBudget,
    estimatedBudgetRange: extracted.estimatedBudgetRange,
    estimatedTimeline: extracted.estimatedTimeline,
    status: session.status,
    hiringMode: session.hiringMode ?? HiringMode.SINGLE,
    teamRoles: (session.teamRoles ?? []).map((r) => formatTeamRoleRecord(r, allMatches)),
    approvedAt: session.approvedAt,
    updatedAt: session.updatedAt,
    matchCount: session._count?.freelancerMatches ?? undefined,
    shortlistedCount: session.shortlistedCount,
    invitedCount: session.invitedCount,
    acceptedCount: session.acceptedCount,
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
    completedProjectsCount: profile.completedProjectsCount ?? 0,
    ratingAvg: profile.ratingAvg ?? null,
    reviewCount: profile.reviewCount ?? 0,
    publicSlug: profile.publicSlug ?? null,
    isCompleted: profile.isCompleted,
    updatedAt: profile.updatedAt,
  };
}

function formatProposal(match) {
  if (
    match.proposedRate == null &&
    !match.proposedTimeline &&
    !match.proposalNote &&
    !match.proposalSubmittedAt
  ) {
    return null;
  }
  return {
    proposedRate: match.proposedRate ?? null,
    proposalType: match.proposalType ?? 'FIXED',
    proposedTimeline: match.proposedTimeline ?? null,
    proposalNote: match.proposalNote ?? null,
    submittedAt: match.proposalSubmittedAt ?? null,
  };
}

function formatMatchRecord(match) {
  return {
    id: match.id,
    ideaSessionId: match.ideaSessionId,
    teamRoleId: match.teamRoleId ?? null,
    roleTitle: match.teamRole?.title ?? match.roleTitle ?? null,
    teamRole: match.teamRole
      ? {
          id: match.teamRole.id,
          title: match.teamRole.title,
          budgetSharePct: match.teamRole.budgetSharePct,
          allocatedBudget: match.teamRole.allocatedBudget ?? null,
          requiredSkills: match.teamRole.requiredSkills ?? [],
        }
      : null,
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
    proposal: formatProposal(match),
    conversationId: match.conversation?.id ?? null,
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
        teamRoles: { orderBy: { orderIndex: 'asc' } },
        freelancerMatches: {
          where: {
            status: {
              in: [MatchStatus.SHORTLISTED, MatchStatus.INVITED, MatchStatus.ACCEPTED],
            },
          },
          select: { status: true, teamRoleId: true },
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
        const acceptedCount = session.freelancerMatches.filter(
          (m) => m.status === MatchStatus.ACCEPTED,
        ).length;
        return formatBriefSummary({
          ...session,
          shortlistedCount,
          invitedCount,
          acceptedCount,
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
        teamRoles: { orderBy: { orderIndex: 'asc' } },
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
        teamRole: true,
        freelancerProfile: true,
        freelancerUser: { select: { id: true, fullName: true } },
        conversation: { select: { id: true } },
      },
    });

    res.json({
      session: formatBriefSummary({ ...session, allMatchesForRoles: matches }),
      matches: matches.map(formatMatchRecord),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * AI generates or resets a project team plan (SINGLE freelancer vs multi-role TEAM) from scope & budget.
 */
router.post(
  '/sessions/:sessionId/team/plan',
  requireAuth,
  requireRole(RoleType.CLIENT),
  async (req, res, next) => {
    try {
      const parsed = teamPlanRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid team plan mode' });
        return;
      }

      const session = await prisma.ideaSession.findUnique({
        where: { id: req.params.sessionId },
        include: {
          _count: { select: { freelancerMatches: true } },
          teamRoles: { orderBy: { orderIndex: 'asc' } },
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
      if (
        session.status !== IdeaStatus.APPROVED &&
        session.status !== IdeaStatus.READY_FOR_MATCHING
      ) {
        res.status(400).json({
          error: 'Approve the project brief in Idea Explain before inviting freelancers.',
        });
        return;
      }

      const activeContract = await prisma.contract.findFirst({
        where: {
          ideaSessionId: session.id,
          status: { not: 'CANCELLED' },
        },
        select: { id: true, status: true },
      });
      if (activeContract) {
        res.status(409).json({
          error: 'Cannot replan team roles once contracts have been drafted or signed on this project.',
        });
        return;
      }

      const plan = await planProjectTeam({
        session,
        requestedMode: parsed.data.mode,
      });

      const updatedSession = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "IdeaSession" WHERE id = ${session.id} FOR UPDATE`;

        const blockingContract = await tx.contract.findFirst({
          where: {
            ideaSessionId: session.id,
            status: { not: 'CANCELLED' },
          },
          select: { id: true },
        });
        if (blockingContract) {
          throw Object.assign(
            new Error('Cannot replan team roles once contracts have been drafted or signed on this project.'),
            { statusCode: 409 },
          );
        }

        const preservedMatches = await tx.freelancerMatch.findMany({
          where: {
            ideaSessionId: session.id,
            status: { in: [MatchStatus.SHORTLISTED, MatchStatus.INVITED, MatchStatus.ACCEPTED] },
          },
          select: { id: true, roleTitle: true },
        });

        await tx.freelancerMatch.updateMany({
          where: {
            ideaSessionId: session.id,
            status: {
              notIn: [MatchStatus.SHORTLISTED, MatchStatus.INVITED, MatchStatus.ACCEPTED],
            },
          },
          data: { teamRoleId: null, roleTitle: null },
        });

        await tx.projectTeamRole.deleteMany({
          where: { ideaSessionId: session.id },
        });

        await tx.ideaSession.update({
          where: { id: session.id },
          data: { hiringMode: plan.hiringMode },
        });

        const createdRoles = [];
        for (const r of plan.roles) {
          const created = await tx.projectTeamRole.create({
            data: {
              ideaSessionId: session.id,
              roleKey: r.roleKey,
              title: r.title,
              responsibilities: r.responsibilities,
              requiredSkills: r.requiredSkills,
              budgetSharePct: r.budgetSharePct,
              allocatedBudget: r.allocatedBudget,
              estimatedDuration: r.estimatedDuration,
              headcount: r.headcount,
              orderIndex: r.orderIndex,
              aiGenerated: true,
            },
          });
          createdRoles.push(created);
        }

        for (const pm of preservedMatches) {
          const matchingRole = createdRoles.find(
            (cr) =>
              pm.roleTitle && cr.title.toLowerCase() === pm.roleTitle.toLowerCase(),
          ) ?? (plan.hiringMode === HiringMode.SINGLE ? createdRoles[0] : null);
          await tx.freelancerMatch.update({
            where: { id: pm.id },
            data: matchingRole
              ? { teamRoleId: matchingRole.id, roleTitle: matchingRole.title }
              : { teamRoleId: null, roleTitle: null },
          });
        }

        return tx.ideaSession.findUnique({
          where: { id: session.id },
          include: {
            _count: { select: { freelancerMatches: true } },
            teamRoles: { orderBy: { orderIndex: 'asc' } },
            freelancerMatches: {
              where: { status: { not: MatchStatus.DISMISSED } },
              select: { status: true, teamRoleId: true },
            },
          },
        });
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        action: 'PROJECT_TEAM_PLANNED',
        entityType: 'IdeaSession',
        entityId: session.id,
        metadata: {
          hiringMode: plan.hiringMode,
          recommendedMode: plan.recommendedMode,
          rolesCount: plan.roles.length,
        },
        req,
      });

      const refreshedMatches = await prisma.freelancerMatch.findMany({
        where: {
          ideaSessionId: session.id,
          status: { not: MatchStatus.DISMISSED },
        },
        orderBy: [{ matchScore: 'desc' }, { skillScore: 'desc' }],
        include: {
          teamRole: true,
          freelancerProfile: true,
          freelancerUser: { select: { id: true, fullName: true } },
          conversation: { select: { id: true } },
        },
      });

      res.json({
        session: formatBriefSummary({
          ...updatedSession,
          allMatchesForRoles: refreshedMatches,
        }),
        matches: refreshedMatches.map(formatMatchRecord),
        hiringMode: plan.hiringMode,
        recommendedMode: plan.recommendedMode,
        planRationale: plan.planRationale,
        aiProvider: plan.aiProvider,
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * Saves client-customized hiringMode (SINGLE vs TEAM) and custom project roles & budget allocation.
 */
router.put(
  '/sessions/:sessionId/team',
  requireAuth,
  requireRole(RoleType.CLIENT),
  async (req, res, next) => {
    try {
      const parsed = saveTeamConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid team configuration' });
        return;
      }

      const session = await prisma.ideaSession.findUnique({
        where: { id: req.params.sessionId },
        include: { teamRoles: true },
      });
      if (!session) {
        res.status(404).json({ error: 'Project brief session not found' });
        return;
      }
      if (session.clientUserId !== req.user.id) {
        res.status(403).json({ error: 'You do not have access to this project brief' });
        return;
      }
      if (
        session.status !== IdeaStatus.APPROVED &&
        session.status !== IdeaStatus.READY_FOR_MATCHING
      ) {
        res.status(400).json({
          error: 'Approve the project brief in Idea Explain before inviting freelancers.',
        });
        return;
      }

      if (parsed.data.hiringMode === HiringMode.SINGLE && parsed.data.roles.length > 1) {
        res.status(400).json({
          error: 'Single freelancer mode supports 1 project lead role. Switch to Team mode for multiple roles.',
        });
        return;
      }
      if (
        parsed.data.hiringMode === HiringMode.SINGLE &&
        parsed.data.roles.some((r) => (r.headcount ?? 1) > 1)
      ) {
        res.status(400).json({
          error: 'Single freelancer mode requires headcount of 1. Switch to Team mode to hire multiple people.',
        });
        return;
      }

      const totalBudget = resolveSessionTotalBudget(session);
      const brief = session.approvedBrief ?? session.structuredBrief ?? {};
      const timeline = brief.estimatedTimeline ?? session.timelineHint ?? '4 - 6 weeks';
      const validInputRoles = parsed.data.roles.filter(
        (r) => r && typeof r.title === 'string' && r.title.trim().length > 0,
      );
      const seenRoleIds = new Set();
      for (const r of validInputRoles) {
        if (r.id) {
          if (seenRoleIds.has(r.id)) {
            res.status(400).json({ error: 'Duplicate team role IDs are not allowed.' });
            return;
          }
          seenRoleIds.add(r.id);
        }
      }

      const normalizedRoles = normalizeTeamRoles(
        validInputRoles.map((r) => ({ ...r, aiGenerated: false })),
        totalBudget,
        timeline,
      );

      const updatedSession = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "IdeaSession" WHERE id = ${session.id} FOR UPDATE`;

        const freshRoles = await tx.projectTeamRole.findMany({
          where: { ideaSessionId: session.id },
          select: { id: true },
        });
        const acceptedMatches = await tx.freelancerMatch.findMany({
          where: {
            ideaSessionId: session.id,
            status: MatchStatus.ACCEPTED,
            teamRoleId: { not: null },
          },
          select: { teamRoleId: true },
        });
        const acceptedCountByRole = new Map();
        for (const m of acceptedMatches) {
          acceptedCountByRole.set(m.teamRoleId, (acceptedCountByRole.get(m.teamRoleId) ?? 0) + 1);
        }

        await tx.ideaSession.update({
          where: { id: session.id },
          data: { hiringMode: parsed.data.hiringMode },
        });

        const keepIds = [];
        for (let idx = 0; idx < normalizedRoles.length; idx += 1) {
          const roleData = normalizedRoles[idx];
          const existingId = validInputRoles[idx]?.id;
          const matchesExisting = existingId && freshRoles.some((tr) => tr.id === existingId);

          if (matchesExisting) {
            const acceptedForRole = acceptedCountByRole.get(existingId) ?? 0;
            if (roleData.headcount < acceptedForRole) {
              throw Object.assign(
                new Error(
                  `Cannot reduce "${roleData.title}" headcount below ${acceptedForRole} already accepted freelancer(s).`,
                ),
                { statusCode: 409 },
              );
            }
            const updatedRole = await tx.projectTeamRole.update({
              where: { id: existingId },
              data: {
                roleKey: roleData.roleKey,
                title: roleData.title,
                responsibilities: roleData.responsibilities,
                requiredSkills: roleData.requiredSkills,
                budgetSharePct: roleData.budgetSharePct,
                allocatedBudget: roleData.allocatedBudget,
                estimatedDuration: roleData.estimatedDuration,
                headcount: roleData.headcount,
                orderIndex: roleData.orderIndex,
                aiGenerated: false,
              },
            });
            keepIds.push(updatedRole.id);
            await tx.freelancerMatch.updateMany({
              where: { ideaSessionId: session.id, teamRoleId: updatedRole.id },
              data: { roleTitle: updatedRole.title },
            });
          } else {
            const createdRole = await tx.projectTeamRole.create({
              data: {
                ideaSessionId: session.id,
                roleKey: roleData.roleKey,
                title: roleData.title,
                responsibilities: roleData.responsibilities,
                requiredSkills: roleData.requiredSkills,
                budgetSharePct: roleData.budgetSharePct,
                allocatedBudget: roleData.allocatedBudget,
                estimatedDuration: roleData.estimatedDuration,
                headcount: roleData.headcount,
                orderIndex: roleData.orderIndex,
                aiGenerated: false,
              },
            });
            keepIds.push(createdRole.id);
          }
        }

        const lockedRemovedMatch = await tx.freelancerMatch.findFirst({
          where: {
            ideaSessionId: session.id,
            teamRoleId: { notIn: keepIds },
            contract: {
              status: { in: ['SIGNED_ACTIVE', 'COMPLETED'] },
            },
          },
          select: { id: true },
        });
        if (lockedRemovedMatch) {
          throw Object.assign(
            new Error('Cannot remove a team role that has a signed or completed contract.'),
            { statusCode: 409 },
          );
        }

        await tx.freelancerMatch.updateMany({
          where: {
            ideaSessionId: session.id,
            teamRoleId: { notIn: keepIds },
          },
          data: { teamRoleId: null, roleTitle: null },
        });

        await tx.projectTeamRole.deleteMany({
          where: {
            ideaSessionId: session.id,
            id: { notIn: keepIds },
          },
        });

        return tx.ideaSession.findUnique({
          where: { id: session.id },
          include: {
            _count: { select: { freelancerMatches: true } },
            teamRoles: { orderBy: { orderIndex: 'asc' } },
            freelancerMatches: {
              where: { status: { not: MatchStatus.DISMISSED } },
              select: { status: true, teamRoleId: true },
            },
          },
        });
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        action: 'PROJECT_TEAM_UPDATED',
        entityType: 'IdeaSession',
        entityId: session.id,
        metadata: {
          hiringMode: parsed.data.hiringMode,
          rolesCount: normalizedRoles.length,
        },
        req,
      });

      const refreshedMatches = await prisma.freelancerMatch.findMany({
        where: {
          ideaSessionId: session.id,
          status: { not: MatchStatus.DISMISSED },
        },
        orderBy: [{ matchScore: 'desc' }, { skillScore: 'desc' }],
        include: {
          teamRole: true,
          freelancerProfile: true,
          freelancerUser: { select: { id: true, fullName: true } },
          conversation: { select: { id: true } },
        },
      });

      res.json({
        session: formatBriefSummary({
          ...updatedSession,
          allMatchesForRoles: refreshedMatches,
        }),
        matches: refreshedMatches.map(formatMatchRecord),
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * Directly shortlists or invites a freelancer from the directory into a brief and optional team role.
 */
router.post(
  '/sessions/:sessionId/invite-freelancer',
  requireAuth,
  requireRole(RoleType.CLIENT),
  async (req, res, next) => {
    try {
      const parsed = inviteDirectorySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invitation payload' });
        return;
      }

      const session = await prisma.ideaSession.findUnique({
        where: { id: req.params.sessionId },
        include: { teamRoles: { orderBy: { orderIndex: 'asc' } } },
      });
      if (!session) {
        res.status(404).json({ error: 'Project brief session not found' });
        return;
      }
      if (session.clientUserId !== req.user.id) {
        res.status(403).json({ error: 'You do not have access to this project brief' });
        return;
      }
      if (
        session.status !== IdeaStatus.APPROVED &&
        session.status !== IdeaStatus.READY_FOR_MATCHING
      ) {
        res.status(400).json({
          error: 'Approve the project brief in Idea Explain before inviting freelancers.',
        });
        return;
      }

      const profile = await prisma.freelancerProfile.findUnique({
        where: { id: parsed.data.freelancerProfileId },
        include: { user: { select: { id: true, fullName: true, isActive: true } } },
      });
      if (!profile || !profile.isCompleted || !profile.user?.isActive) {
        res.status(404).json({ error: 'Freelancer profile not found or inactive' });
        return;
      }

      let targetRole = null;
      if (parsed.data.teamRoleId) {
        targetRole = session.teamRoles.find((r) => r.id === parsed.data.teamRoleId) ?? null;
        if (!targetRole) {
          res.status(400).json({ error: 'Selected team role does not belong to this project' });
          return;
        }
      } else if (session.teamRoles.length === 1) {
        targetRole = session.teamRoles[0];
      }

      const existing = await prisma.freelancerMatch.findUnique({
        where: {
          ideaSessionId_freelancerProfileId: {
            ideaSessionId: session.id,
            freelancerProfileId: profile.id,
          },
        },
        include: { conversation: { select: { id: true } } },
      });

      if (existing?.status === MatchStatus.ACCEPTED) {
        res.status(409).json({
          error: 'Freelancer already accepted an invitation on this project.',
          conversationId: existing.conversation?.id ?? null,
        });
        return;
      }

      const result = await matchFreelancersForBrief({
        session,
        candidates: [profile],
        teamRole: targetRole,
      });
      const scored = result.matches[0];

      const isUnavailable = profile.availabilityStatus === AvailabilityStatus.UNAVAILABLE;
      const fallbackAvailScore = isUnavailable ? 0 : 85;
      const fallbackAvailSummary = isUnavailable
        ? 'Unavailable'
        : profile.availabilityStatus === AvailabilityStatus.PARTIALLY_AVAILABLE
          ? `Partially available (${profile.weeklyHours ?? 20} hrs/week)`
          : `Available (${profile.weeklyHours ?? 40} hrs/week)`;

      const saved = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "IdeaSession" WHERE id = ${session.id} FOR UPDATE`;
        const freshExisting = await tx.freelancerMatch.findUnique({
          where: {
            ideaSessionId_freelancerProfileId: {
              ideaSessionId: session.id,
              freelancerProfileId: profile.id,
            },
          },
          include: { conversation: { select: { id: true } } },
        });

        if (freshExisting?.status === MatchStatus.ACCEPTED) {
          throw Object.assign(
            new Error('Freelancer already accepted an invitation on this project.'),
            { statusCode: 409 },
          );
        }

        return tx.freelancerMatch.upsert({
          where: {
            ideaSessionId_freelancerProfileId: {
              ideaSessionId: session.id,
              freelancerProfileId: profile.id,
            },
          },
          create: {
            ideaSessionId: session.id,
            teamRoleId: targetRole?.id ?? null,
            roleTitle: targetRole?.title ?? null,
            freelancerProfileId: profile.id,
            freelancerUserId: profile.userId,
            matchScore: scored?.matchScore ?? 75,
            skillScore: scored?.skillScore ?? 75,
            rateFitScore: scored?.rateFitScore ?? 75,
            availabilityScore: scored?.availabilityScore ?? fallbackAvailScore,
            matchedSkills: scored?.matchedSkills ?? [],
            missingSkills: scored?.missingSkills ?? [],
            explanation:
              scored?.explanation ??
              `Selected directly by client for ${targetRole?.title ?? session.title}.`,
            fitHighlights: scored?.fitHighlights ?? ['Client selected from directory'],
            rateFitSummary: scored?.rateFitSummary ?? 'Rate aligned with project scope',
            availabilitySummary: scored?.availabilitySummary ?? fallbackAvailSummary,
            aiProvider: 'client-directory',
            status: parsed.data.status,
          },
          update: {
            teamRoleId: targetRole?.id ?? freshExisting?.teamRoleId ?? null,
            roleTitle: targetRole?.title ?? freshExisting?.roleTitle ?? null,
            status: parsed.data.status,
            ...(scored
              ? {
                  matchScore: scored.matchScore,
                  skillScore: scored.skillScore,
                  rateFitScore: scored.rateFitScore,
                  availabilityScore: scored.availabilityScore,
                  matchedSkills: scored.matchedSkills,
                  missingSkills: scored.missingSkills,
                  explanation: scored.explanation,
                  fitHighlights: scored.fitHighlights,
                  rateFitSummary: scored.rateFitSummary,
                  availabilitySummary: scored.availabilitySummary,
                  aiProvider: 'client-directory',
                }
              : {
                  availabilityScore: fallbackAvailScore,
                  availabilitySummary: fallbackAvailSummary,
                }),
          },
          include: {
            teamRole: true,
            freelancerProfile: true,
            freelancerUser: { select: { id: true, fullName: true } },
            conversation: { select: { id: true } },
          },
        });
      });

      if (saved.status === MatchStatus.INVITED) {
        publishToUsers([saved.freelancerUserId], 'invitation_updated', {
          matchId: saved.id,
          ideaSessionId: saved.ideaSessionId,
          status: saved.status,
        });
      }

      res.status(201).json({ match: formatMatchRecord(saved) });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * Runs the Phase 3 Freelancer Matching Agent on an approved brief (optionally scoped to a Team Role).
 */
router.post('/sessions/:sessionId/run', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const clientUserId = req.user.id;
    const parsedBody = runMatchingSchema.safeParse(req.body ?? {});
    const requestedRoleId = parsedBody.success ? parsedBody.data.teamRoleId ?? null : null;

    const session = await prisma.ideaSession.findUnique({
      where: { id: req.params.sessionId },
      include: { teamRoles: { orderBy: { orderIndex: 'asc' } } },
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

    let targetRole = null;
    if (requestedRoleId) {
      targetRole = session.teamRoles.find((r) => r.id === requestedRoleId) ?? null;
      if (!targetRole) {
        res.status(400).json({ error: 'Selected team role does not belong to this project brief' });
        return;
      }
    } else if (session.teamRoles.length > 0 && session.hiringMode === HiringMode.TEAM) {
      targetRole = session.teamRoles[0];
    } else if (session.teamRoles.length === 1) {
      targetRole = session.teamRoles[0];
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

    const result = await matchFreelancersForBrief({ session, candidates, teamRole: targetRole });

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "IdeaSession" WHERE id = ${session.id} FOR UPDATE`;
      const existing = await tx.freelancerMatch.findMany({
        where: { ideaSessionId: session.id },
        select: {
          id: true,
          freelancerProfileId: true,
          status: true,
          teamRoleId: true,
          matchScore: true,
        },
      });
      const existingByProfileId = new Map(
        existing.map((e) => [e.freelancerProfileId, e]),
      );
      const nextIds = new Set(result.matches.map((m) => m.freelancerProfileId));

      const staleSuggestedIds = existing
        .filter(
          (e) =>
            e.status === MatchStatus.SUGGESTED &&
            (targetRole ? e.teamRoleId === targetRole.id || e.teamRoleId === null : !e.teamRoleId) &&
            !nextIds.has(e.freelancerProfileId),
        )
        .map((e) => e.id);

      if (staleSuggestedIds.length > 0) {
        await tx.freelancerMatch.deleteMany({
          where: { id: { in: staleSuggestedIds }, status: MatchStatus.SUGGESTED },
        });
      }

      for (const match of result.matches) {
        const prior = existingByProfileId.get(match.freelancerProfileId);
        // Never resurrect or overwrite candidates who were dismissed or already declined
        if (prior?.status === MatchStatus.DISMISSED || prior?.status === MatchStatus.DECLINED) {
          continue;
        }

        // Preserve shortlisted/invited/accepted matches assigned to another role (or unassigned),
        // and keep suggested matches on another role unless the new role is a stronger fit.
        const isCommittedMatch =
          prior &&
          [MatchStatus.SHORTLISTED, MatchStatus.INVITED, MatchStatus.ACCEPTED].includes(
            prior.status,
          );
        const lockedToOtherRole =
          prior &&
          targetRole &&
          prior.teamRoleId !== targetRole.id &&
          (isCommittedMatch ||
            (prior.teamRoleId && match.matchScore <= (prior.matchScore ?? 0)));

        if (lockedToOtherRole) continue;

        await tx.freelancerMatch.upsert({
          where: {
            ideaSessionId_freelancerProfileId: {
              ideaSessionId: session.id,
              freelancerProfileId: match.freelancerProfileId,
            },
          },
          create: {
            ideaSessionId: session.id,
            teamRoleId: targetRole?.id ?? null,
            roleTitle: targetRole?.title ?? null,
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
            teamRoleId: targetRole?.id ?? null,
            roleTitle: targetRole?.title ?? null,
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
        teamRole: true,
        freelancerProfile: true,
        freelancerUser: { select: { id: true, fullName: true } },
        conversation: { select: { id: true } },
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
        teamRoleId: targetRole?.id ?? null,
        roleTitle: targetRole?.title ?? null,
      },
      req,
    });

    res.json({
      session: formatBriefSummary({
        ...session,
        _count: { freelancerMatches: savedMatches.length },
        allMatchesForRoles: savedMatches,
      }),
      matches: savedMatches.map(formatMatchRecord),
      activeRoleId: targetRole?.id ?? null,
      aiProvider: result.aiProvider,
      totalEvaluated: result.totalEvaluated,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Runs AI matching across ALL team roles on a project in one pass, distributing top candidates across open roles.
 */
router.post('/sessions/:sessionId/run-all', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const clientUserId = req.user.id;
    let session = await prisma.ideaSession.findUnique({
      where: { id: req.params.sessionId },
      include: { teamRoles: { orderBy: { orderIndex: 'asc' } } },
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

    if (session.teamRoles.length === 0) {
      const plan = await planProjectTeam({
        session,
        requestedMode: session.hiringMode === HiringMode.TEAM ? 'TEAM' : 'AUTO',
      });
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "IdeaSession" WHERE id = ${session.id} FOR UPDATE`;
        const existingRoleCount = await tx.projectTeamRole.count({
          where: { ideaSessionId: session.id },
        });
        if (existingRoleCount > 0) return;

        await tx.ideaSession.update({
          where: { id: session.id },
          data: { hiringMode: plan.hiringMode },
        });
        for (const r of plan.roles) {
          await tx.projectTeamRole.create({
            data: {
              ideaSessionId: session.id,
              roleKey: r.roleKey,
              title: r.title,
              responsibilities: r.responsibilities,
              requiredSkills: r.requiredSkills,
              budgetSharePct: r.budgetSharePct,
              allocatedBudget: r.allocatedBudget,
              estimatedDuration: r.estimatedDuration,
              headcount: r.headcount,
              orderIndex: r.orderIndex,
              aiGenerated: true,
            },
          });
        }
      });
      session = await prisma.ideaSession.findUnique({
        where: { id: session.id },
        include: { teamRoles: { orderBy: { orderIndex: 'asc' } } },
      });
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

    const roles = session.teamRoles;
    const roleResults = await Promise.all(
      roles.map(async (role) => {
        const result = await matchFreelancersForBrief({ session, candidates, teamRole: role });
        return { role, matches: result.matches, aiProvider: result.aiProvider };
      }),
    );

    const existing = await prisma.freelancerMatch.findMany({
      where: { ideaSessionId: session.id },
      select: {
        id: true,
        freelancerProfileId: true,
        status: true,
        teamRoleId: true,
      },
    });
    const existingByProfileId = new Map(existing.map((e) => [e.freelancerProfileId, e]));

    // Round-robin pick best unique candidates across all roles so every role receives top matches
    const assignedProfileIds = new Set(
      existing
        .filter((e) =>
          [
            MatchStatus.DISMISSED,
            MatchStatus.DECLINED,
            MatchStatus.SHORTLISTED,
            MatchStatus.INVITED,
            MatchStatus.ACCEPTED,
          ].includes(e.status),
        )
        .map((e) => e.freelancerProfileId),
    );

    const assignments = [];
    const maxSlotsPerRole = Math.max(4, Math.ceil(candidates.length / Math.max(1, roles.length)));
    const rolePickCounts = new Map(roles.map((r) => [r.id, 0]));

    for (let round = 0; round < maxSlotsPerRole; round += 1) {
      let pickedAny = false;
      for (const { role, matches: roleMatches, aiProvider } of roleResults) {
        if ((rolePickCounts.get(role.id) ?? 0) >= maxSlotsPerRole) continue;
        const nextCandidate = roleMatches.find(
          (m) => !assignedProfileIds.has(m.freelancerProfileId),
        );
        if (!nextCandidate) continue;
        assignedProfileIds.add(nextCandidate.freelancerProfileId);
        rolePickCounts.set(role.id, (rolePickCounts.get(role.id) ?? 0) + 1);
        assignments.push({ role, match: nextCandidate, aiProvider });
        pickedAny = true;
      }
      if (!pickedAny) break;
    }

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "IdeaSession" WHERE id = ${session.id} FOR UPDATE`;
      const freshExisting = await tx.freelancerMatch.findMany({
        where: { ideaSessionId: session.id },
        select: {
          id: true,
          freelancerProfileId: true,
          status: true,
          teamRoleId: true,
        },
      });
      const freshByProfileId = new Map(freshExisting.map((e) => [e.freelancerProfileId, e]));
      const protectedStatuses = new Set([
        MatchStatus.DISMISSED,
        MatchStatus.DECLINED,
        MatchStatus.SHORTLISTED,
        MatchStatus.INVITED,
        MatchStatus.ACCEPTED,
      ]);

      const assignedIds = new Set(assignments.map((a) => a.match.freelancerProfileId));
      const staleSuggestedIds = freshExisting
        .filter(
          (e) =>
            e.status === MatchStatus.SUGGESTED && !assignedIds.has(e.freelancerProfileId),
        )
        .map((e) => e.id);

      if (staleSuggestedIds.length > 0) {
        await tx.freelancerMatch.deleteMany({
          where: { id: { in: staleSuggestedIds }, status: MatchStatus.SUGGESTED },
        });
      }

      for (const { role, match, aiProvider } of assignments) {
        const prior = freshByProfileId.get(match.freelancerProfileId);
        if (prior && protectedStatuses.has(prior.status)) {
          continue;
        }
        await tx.freelancerMatch.upsert({
          where: {
            ideaSessionId_freelancerProfileId: {
              ideaSessionId: session.id,
              freelancerProfileId: match.freelancerProfileId,
            },
          },
          create: {
            ideaSessionId: session.id,
            teamRoleId: role.id,
            roleTitle: role.title,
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
            aiProvider,
            status: MatchStatus.SUGGESTED,
          },
          update: {
            teamRoleId: role.id,
            roleTitle: role.title,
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
            aiProvider,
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
        teamRole: true,
        freelancerProfile: true,
        freelancerUser: { select: { id: true, fullName: true } },
        conversation: { select: { id: true } },
      },
    });

    await recordAuditLog({
      actorUserId: clientUserId,
      action: 'PROJECT_TEAM_MATCHED_ALL_ROLES',
      entityType: 'IdeaSession',
      entityId: session.id,
      metadata: {
        rolesCount: roles.length,
        matchesReturned: savedMatches.length,
      },
      req,
    });

    res.json({
      session: formatBriefSummary({
        ...session,
        _count: { freelancerMatches: savedMatches.length },
        allMatchesForRoles: savedMatches,
      }),
      matches: savedMatches.map(formatMatchRecord),
      totalEvaluated: candidates.length,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Returns the full Project Team Roster (roles, seats filled, assigned members, and readiness).
 * Accessible to the project's client or any accepted freelancer on the team.
 */
router.get('/sessions/:sessionId/team', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const session = await prisma.ideaSession.findUnique({
      where: { id: req.params.sessionId },
      include: {
        client: {
          select: {
            id: true,
            fullName: true,
            clientProfile: { select: { companyName: true, industry: true } },
          },
        },
        teamRoles: { orderBy: { orderIndex: 'asc' } },
        freelancerMatches: {
          where: { status: { not: MatchStatus.DISMISSED } },
          orderBy: [{ matchScore: 'desc' }],
          include: {
            teamRole: true,
            freelancerProfile: true,
            freelancerUser: { select: { id: true, fullName: true } },
            conversation: { select: { id: true } },
            contract: { select: { id: true, status: true, contractCode: true, totalAmount: true } },
          },
        },
      },
    });

    if (!session) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const isClient = session.clientUserId === userId;
    const viewerMatch = session.freelancerMatches.find(
      (m) => m.freelancerUserId === userId && m.status === MatchStatus.ACCEPTED,
    );
    if (!isClient && !viewerMatch) {
      res.status(403).json({ error: 'You do not have access to this project team' });
      return;
    }

    const visibleStatuses = isClient
      ? [MatchStatus.SHORTLISTED, MatchStatus.INVITED, MatchStatus.ACCEPTED]
      : [MatchStatus.ACCEPTED];
    const rosterMatches = session.freelancerMatches.filter((m) =>
      visibleStatuses.includes(m.status),
    );

    const extracted = extractProjectBriefFields(session);
    const totalBudgetNumeric = resolveSessionTotalBudget(session);

    const roles = session.teamRoles.map((role) => {
      const formattedRole = formatTeamRoleRecord(role, session.freelancerMatches);
      const members = rosterMatches
        .filter((m) => m.teamRoleId === role.id)
        .map((m) => ({
          ...formatMatchRecord(m),
          contract: m.contract
            ? {
                id: m.contract.id,
                contractCode: m.contract.contractCode,
                status: m.contract.status,
                totalAmount: m.contract.totalAmount,
              }
            : null,
        }));
      return {
        ...formattedRole,
        members,
      };
    });

    const unassignedMembers = rosterMatches
      .filter((m) => !m.teamRoleId)
      .map((m) => ({
        ...formatMatchRecord(m),
        contract: m.contract
          ? {
              id: m.contract.id,
              contractCode: m.contract.contractCode,
              status: m.contract.status,
              totalAmount: m.contract.totalAmount,
            }
          : null,
      }));

    const totalSeats = roles.reduce((sum, r) => sum + (r.headcount ?? 1), 0);
    const filledSeats = roles.reduce((sum, r) => sum + (r.acceptedCount ?? 0), 0);
    const invitedSeats = roles.reduce((sum, r) => sum + (r.invitedCount ?? 0), 0);
    const openRolesCount = roles.filter((r) => (r.openSeats ?? 0) > 0).length;
    const allocatedBudgetTotal = roles.reduce((sum, r) => sum + (r.allocatedBudget ?? 0), 0);

    res.json({
      project: {
        id: session.id,
        title: extracted.projectTitle,
        hiringMode: session.hiringMode ?? HiringMode.SINGLE,
        clientTargetBudget: extracted.clientTargetBudget,
        estimatedBudgetRange: extracted.estimatedBudgetRange,
        estimatedTimeline: extracted.estimatedTimeline,
        clientName: session.client.fullName,
        companyName: session.client.clientProfile?.companyName ?? null,
      },
      teamSummary: {
        totalRoles: roles.length,
        totalSeats,
        filledSeats,
        invitedSeats,
        acceptedTotal: session.freelancerMatches.filter((m) => m.status === MatchStatus.ACCEPTED)
          .length,
        openRolesCount,
        allocatedBudgetTotal,
        targetBudgetNumeric: totalBudgetNumeric,
      },
      roles,
      unassignedMembers,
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

    const matchId = req.params.matchId;
    const { updated, previousStatus } = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "FreelancerMatch" WHERE id = ${matchId} FOR UPDATE`;

      const existing = await tx.freelancerMatch.findUnique({
        where: { id: matchId },
        include: {
          ideaSession: { select: { clientUserId: true } },
          conversation: { select: { id: true } },
        },
      });

      if (!existing) {
        throw Object.assign(new Error('Match record not found'), { statusCode: 404 });
      }
      if (existing.ideaSession.clientUserId !== req.user.id) {
        throw Object.assign(new Error('You do not have access to this match'), { statusCode: 403 });
      }
      if (existing.status === MatchStatus.ACCEPTED) {
        const err = new Error('Freelancer already accepted this project invitation');
        err.statusCode = 409;
        throw err;
      }

      let nextTeamRoleId = existing.teamRoleId;
      let nextRoleTitle = existing.roleTitle;
      if (parsed.data.teamRoleId !== undefined) {
        if (parsed.data.teamRoleId) {
          const assignedRole = await tx.projectTeamRole.findFirst({
            where: { id: parsed.data.teamRoleId, ideaSessionId: existing.ideaSessionId },
            select: { id: true, title: true },
          });
          if (!assignedRole) {
            throw Object.assign(new Error('Selected team role does not belong to this project'), {
              statusCode: 400,
            });
          }
          nextTeamRoleId = assignedRole.id;
          nextRoleTitle = assignedRole.title;
        } else {
          nextTeamRoleId = null;
          nextRoleTitle = null;
        }
      }

      const nextMatch = await tx.freelancerMatch.update({
        where: { id: existing.id },
        data: {
          status: parsed.data.status,
          teamRoleId: nextTeamRoleId,
          roleTitle: nextRoleTitle,
        },
        include: {
          teamRole: true,
          freelancerProfile: true,
          freelancerUser: { select: { id: true, fullName: true } },
          conversation: { select: { id: true } },
        },
      });

      return { updated: nextMatch, previousStatus: existing.status };
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'FREELANCER_MATCH_STATUS_UPDATED',
      entityType: 'FreelancerMatch',
      entityId: updated.id,
      metadata: { status: updated.status, freelancerUserId: updated.freelancerUserId },
      req,
    });

    if (updated.status === MatchStatus.INVITED || previousStatus === MatchStatus.INVITED) {
      publishToUsers([updated.freelancerUserId], 'invitation_updated', {
        matchId: updated.id,
        ideaSessionId: updated.ideaSessionId,
        status: updated.status,
      });
    }

    res.json({ match: formatMatchRecord(updated) });
  } catch (err) {
    next(err);
  }
});

/**
 * Assigns or reassigns a matched/shortlisted/accepted freelancer to a specific project team role.
 */
router.patch('/matches/:matchId/role', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const parsed = assignMatchRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid team role assignment payload' });
      return;
    }

    const existing = await prisma.freelancerMatch.findUnique({
      where: { id: req.params.matchId },
      include: {
        ideaSession: { select: { id: true, clientUserId: true } },
        contract: { select: { id: true, status: true } },
      },
    });
    if (!existing) {
      res.status(404).json({ error: 'Match record not found' });
      return;
    }
    if (existing.ideaSession.clientUserId !== req.user.id) {
      res.status(403).json({ error: 'You do not have access to this match' });
      return;
    }
    if (
      existing.contract &&
      ['SIGNED_ACTIVE', 'COMPLETED'].includes(existing.contract.status)
    ) {
      res.status(409).json({
        error: 'Cannot change team role after a contract has been signed.',
      });
      return;
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "FreelancerMatch" WHERE id = ${existing.id} FOR UPDATE`;
      const freshMatch = await tx.freelancerMatch.findUnique({
        where: { id: existing.id },
        select: { id: true, status: true, teamRoleId: true },
      });
      if (!freshMatch) {
        throw Object.assign(new Error('Match record not found'), { statusCode: 404 });
      }

      let nextTeamRoleId = null;
      let nextRoleTitle = null;
      if (parsed.data.teamRoleId) {
        await tx.$queryRaw`SELECT id FROM "ProjectTeamRole" WHERE id = ${parsed.data.teamRoleId} FOR UPDATE`;
        const assignedRole = await tx.projectTeamRole.findFirst({
          where: { id: parsed.data.teamRoleId, ideaSessionId: existing.ideaSessionId },
          select: { id: true, title: true, headcount: true },
        });
        if (!assignedRole) {
          throw Object.assign(new Error('Selected team role does not belong to this project'), {
            statusCode: 400,
          });
        }
        if (freshMatch.status === MatchStatus.ACCEPTED && freshMatch.teamRoleId !== assignedRole.id) {
          const filledCount = await tx.freelancerMatch.count({
            where: {
              teamRoleId: assignedRole.id,
              status: MatchStatus.ACCEPTED,
              id: { not: freshMatch.id },
            },
          });
          if (filledCount >= Math.max(1, assignedRole.headcount)) {
            throw Object.assign(
              new Error(`All seats for "${assignedRole.title}" are already filled.`),
              { statusCode: 409 },
            );
          }
        }
        nextTeamRoleId = assignedRole.id;
        nextRoleTitle = assignedRole.title;
      }

      return tx.freelancerMatch.update({
        where: { id: existing.id },
        data: {
          teamRoleId: nextTeamRoleId,
          roleTitle: nextRoleTitle,
        },
        include: {
          teamRole: true,
          freelancerProfile: true,
          freelancerUser: { select: { id: true, fullName: true } },
          conversation: { select: { id: true } },
        },
      });
    });

    const nextTeamRoleId = updated.teamRoleId ?? null;
    const nextRoleTitle = updated.roleTitle ?? null;

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'FREELANCER_MATCH_ROLE_ASSIGNED',
      entityType: 'FreelancerMatch',
      entityId: updated.id,
      metadata: {
        teamRoleId: nextTeamRoleId,
        roleTitle: nextRoleTitle,
      },
      req,
    });

    if ([MatchStatus.INVITED, MatchStatus.ACCEPTED].includes(updated.status)) {
      publishToUsers([updated.freelancerUserId], 'invitation_updated', {
        matchId: updated.id,
        ideaSessionId: updated.ideaSessionId,
        status: updated.status,
      });
    }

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
        conversation: { select: { id: true } },
        teamRole: true,
        ideaSession: {
          include: {
            client: {
              select: {
                fullName: true,
                clientProfile: {
                  select: { companyName: true, clientType: true, country: true, industry: true },
                },
              },
            },
            teamRoles: {
              orderBy: { orderIndex: 'asc' },
              select: {
                id: true,
                title: true,
                headcount: true,
                budgetSharePct: true,
                allocatedBudget: true,
              },
            },
            freelancerMatches: {
              where: { status: MatchStatus.ACCEPTED },
              select: {
                id: true,
                teamRoleId: true,
                roleTitle: true,
                freelancerUserId: true,
                freelancerUser: { select: { fullName: true } },
              },
            },
          },
        },
      },
    });

    res.json({
      jobs: matches.map((m) => {
        const extracted = extractProjectBriefFields(m.ideaSession);
        const isTeam = m.ideaSession.hiringMode === HiringMode.TEAM;
        const acceptedMatches = m.ideaSession.freelancerMatches ?? [];
        const teamRoster = isTeam
          ? (m.ideaSession.teamRoles ?? []).map((r) => {
              const roleAccepted = acceptedMatches.filter((am) => am.teamRoleId === r.id);
              return {
                roleId: r.id,
                roleTitle: r.title,
                headcount: r.headcount ?? 1,
                budgetSharePct: r.budgetSharePct,
                allocatedBudget: r.allocatedBudget ?? null,
                openSeats: Math.max(0, (r.headcount ?? 1) - roleAccepted.length),
                acceptedMembers: roleAccepted.map((am) => ({
                  userId: am.freelancerUserId,
                  fullName: am.freelancerUser?.fullName ?? 'Teammate',
                  isSelf: am.freelancerUserId === req.user.id,
                })),
              };
            })
          : [];
        return {
          matchId: m.id,
          status: m.status,
          proposal: formatProposal(m),
          teamRoleId: m.teamRoleId ?? null,
          roleTitle: m.teamRole?.title ?? m.roleTitle ?? null,
          hiringMode: m.ideaSession.hiringMode ?? HiringMode.SINGLE,
          teamRoster,
          teamRole: m.teamRole
            ? {
                id: m.teamRole.id,
                title: m.teamRole.title,
                responsibilities: m.teamRole.responsibilities,
                requiredSkills: m.teamRole.requiredSkills ?? [],
                budgetSharePct: m.teamRole.budgetSharePct,
                allocatedBudget: m.teamRole.allocatedBudget ?? null,
                estimatedDuration: m.teamRole.estimatedDuration ?? null,
              }
            : null,
          conversationId: m.conversation?.id ?? null,
          matchScore: m.matchScore,
          skillScore: m.skillScore,
          rateFitScore: m.rateFitScore,
          availabilityScore: m.availabilityScore,
          matchedSkills: m.matchedSkills ?? [],
          missingSkills: m.missingSkills ?? [],
          explanation: m.explanation,
          fitHighlights: m.fitHighlights ?? [],
          rateFitSummary: m.rateFitSummary,
          availabilitySummary: m.availabilitySummary,
          createdAt: m.createdAt,
          updatedAt: m.updatedAt,
          project: {
            id: m.ideaSession.id,
            title: extracted.projectTitle,
            summary: extracted.summary,
            problemStatement: extracted.problemStatement,
            platforms: extracted.platforms,
            targetUsers: extracted.targetUsers,
            coreFeatures: extracted.coreFeatures,
            recommendedSkills: extracted.recommendedSkills,
            suggestedMilestones: extracted.suggestedMilestones,
            clientTargetBudget: extracted.clientTargetBudget,
            estimatedBudgetRange: extracted.estimatedBudgetRange,
            estimatedTimeline: extracted.estimatedTimeline,
            openQuestions: extracted.openQuestions,
            clarityScore: extracted.clarityScore,
            category: extracted.category,
            approvedAt: m.ideaSession.approvedAt,
            clientName: m.ideaSession.client.fullName,
            companyName: m.ideaSession.client.clientProfile?.companyName ?? null,
            clientType: m.ideaSession.client.clientProfile?.clientType ?? null,
            clientCountry: m.ideaSession.client.clientProfile?.country ?? null,
            clientIndustry: m.ideaSession.client.clientProfile?.industry ?? null,
          },
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Freelancer endpoint: accepts or declines a client's project invitation.
 * Accepting unlocks a real-time Conversation between the client and freelancer.
 */
router.post('/freelancer/invitations/:matchId/respond', requireAuth, requireRole(RoleType.FREELANCER), async (req, res, next) => {
  try {
    const parsed = respondInvitationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid invitation response payload',
      });
      return;
    }

    const matchId = req.params.matchId;

    if (parsed.data.action === 'ACCEPT') {
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "FreelancerMatch" WHERE id = ${matchId} FOR UPDATE`;
        const existing = await tx.freelancerMatch.findUnique({
          where: { id: matchId },
          include: {
            ideaSession: { select: { id: true, clientUserId: true, title: true, hiringMode: true } },
            teamRole: { select: { id: true, headcount: true } },
          },
        });

        if (!existing) {
          throw Object.assign(new Error('Invitation not found'), { statusCode: 404 });
        }
        if (existing.freelancerUserId !== req.user.id) {
          throw Object.assign(new Error('You do not have access to this invitation'), {
            statusCode: 403,
          });
        }
        if (existing.status !== MatchStatus.INVITED && existing.status !== MatchStatus.ACCEPTED) {
          throw Object.assign(new Error('Only invited projects can be accepted'), {
            statusCode: 400,
          });
        }

        if (existing.status === MatchStatus.INVITED && existing.teamRoleId && existing.teamRole) {
          await tx.$queryRaw`SELECT id FROM "ProjectTeamRole" WHERE id = ${existing.teamRoleId} FOR UPDATE`;
          const filledCount = await tx.freelancerMatch.count({
            where: {
              teamRoleId: existing.teamRoleId,
              status: MatchStatus.ACCEPTED,
            },
          });
          if (filledCount >= Math.max(1, existing.teamRole.headcount)) {
            throw Object.assign(
              new Error('All seats for this team role have already been filled.'),
              { statusCode: 409 },
            );
          }
        } else if (
          existing.status === MatchStatus.INVITED &&
          existing.ideaSession.hiringMode === HiringMode.SINGLE
        ) {
          await tx.$queryRaw`SELECT id FROM "IdeaSession" WHERE id = ${existing.ideaSession.id} FOR UPDATE`;
          const acceptedCount = await tx.freelancerMatch.count({
            where: {
              ideaSessionId: existing.ideaSession.id,
              status: MatchStatus.ACCEPTED,
            },
          });
          if (acceptedCount >= 1) {
            throw Object.assign(
              new Error('Another freelancer has already accepted this single-lead project.'),
              { statusCode: 409 },
            );
          }
        }

        const hasProposalFields =
          parsed.data.proposedRate !== undefined ||
          Boolean(parsed.data.proposedTimeline?.trim()) ||
          Boolean(parsed.data.proposalNote?.trim());

        const updatedMatch = await tx.freelancerMatch.update({
          where: { id: existing.id },
          data: {
            status: MatchStatus.ACCEPTED,
            ...(hasProposalFields
              ? {
                  proposedRate: parsed.data.proposedRate ?? existing.proposedRate ?? null,
                  proposalType: parsed.data.proposalType ?? existing.proposalType ?? 'FIXED',
                  proposedTimeline:
                    parsed.data.proposedTimeline?.trim() || existing.proposedTimeline || null,
                  proposalNote: parsed.data.proposalNote?.trim() || existing.proposalNote || null,
                  proposalSubmittedAt: new Date(),
                }
              : {}),
          },
        });

        const conversation = await tx.conversation.upsert({
          where: {
            ideaSessionId_clientUserId_freelancerUserId: {
              ideaSessionId: existing.ideaSession.id,
              clientUserId: existing.ideaSession.clientUserId,
              freelancerUserId: existing.freelancerUserId,
            },
          },
          create: {
            ideaSessionId: existing.ideaSession.id,
            freelancerMatchId: existing.id,
            clientUserId: existing.ideaSession.clientUserId,
            freelancerUserId: existing.freelancerUserId,
          },
          update: {
            freelancerMatchId: existing.id,
          },
        });

        return { existing, updatedMatch, conversation };
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        action: 'FREELANCER_INVITATION_ACCEPTED',
        entityType: 'FreelancerMatch',
        entityId: result.existing.id,
        metadata: {
          ideaSessionId: result.existing.ideaSession.id,
          conversationId: result.conversation.id,
        },
        req,
      });

      publishToUsers(
        [result.existing.ideaSession.clientUserId, result.existing.freelancerUserId],
        'invitation_updated',
        {
          matchId: result.existing.id,
          ideaSessionId: result.existing.ideaSession.id,
          status: MatchStatus.ACCEPTED,
          conversationId: result.conversation.id,
        },
      );

      res.json({
        status: MatchStatus.ACCEPTED,
        conversationId: result.conversation.id,
        proposal: formatProposal(result.updatedMatch),
      });
      return;
    }

    const declinedExisting = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "FreelancerMatch" WHERE id = ${matchId} FOR UPDATE`;
      const existing = await tx.freelancerMatch.findUnique({
        where: { id: matchId },
        include: {
          ideaSession: { select: { id: true, clientUserId: true, title: true } },
        },
      });

      if (!existing) {
        throw Object.assign(new Error('Invitation not found'), { statusCode: 404 });
      }
      if (existing.freelancerUserId !== req.user.id) {
        throw Object.assign(new Error('You do not have access to this invitation'), {
          statusCode: 403,
        });
      }
      if (existing.status !== MatchStatus.INVITED) {
        throw Object.assign(new Error('Only pending invitations can be declined'), {
          statusCode: 400,
        });
      }

      await tx.freelancerMatch.update({
        where: { id: existing.id },
        data: { status: MatchStatus.DECLINED },
      });

      return existing;
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'FREELANCER_INVITATION_DECLINED',
      entityType: 'FreelancerMatch',
      entityId: declinedExisting.id,
      metadata: { ideaSessionId: declinedExisting.ideaSession.id },
      req,
    });

    publishToUsers(
      [declinedExisting.ideaSession.clientUserId, declinedExisting.freelancerUserId],
      'invitation_updated',
      {
        matchId: declinedExisting.id,
        ideaSessionId: declinedExisting.ideaSession.id,
        status: MatchStatus.DECLINED,
        conversationId: null,
      },
    );

    res.json({
      status: MatchStatus.DECLINED,
      conversationId: null,
    });
  } catch (err) {
    next(err);
  }
});

export default router;

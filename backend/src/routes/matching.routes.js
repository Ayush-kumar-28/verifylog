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
    headcount: role.headcount ?? 1,
    orderIndex: role.orderIndex,
    aiGenerated: role.aiGenerated,
    shortlistedCount: roleMatches.filter((m) => m.status === MatchStatus.SHORTLISTED).length,
    invitedCount: roleMatches.filter((m) => m.status === MatchStatus.INVITED).length,
    acceptedCount: roleMatches.filter((m) => m.status === MatchStatus.ACCEPTED).length,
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
    isCompleted: profile.isCompleted,
    updatedAt: profile.updatedAt,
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

      const plan = await planProjectTeam({
        session,
        requestedMode: parsed.data.mode,
      });

      const updatedSession = await prisma.$transaction(async (tx) => {
        const preservedMatches = await tx.freelancerMatch.findMany({
          where: {
            ideaSessionId: session.id,
            status: { in: [MatchStatus.INVITED, MatchStatus.ACCEPTED] },
          },
          select: { id: true, roleTitle: true },
        });

        await tx.freelancerMatch.updateMany({
          where: {
            ideaSessionId: session.id,
            status: { notIn: [MatchStatus.INVITED, MatchStatus.ACCEPTED] },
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
          if (matchingRole) {
            await tx.freelancerMatch.update({
              where: { id: pm.id },
              data: { teamRoleId: matchingRole.id, roleTitle: matchingRole.title },
            });
          }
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

      if (parsed.data.hiringMode === HiringMode.SINGLE && parsed.data.roles.length > 1) {
        res.status(400).json({
          error: 'Single freelancer mode supports 1 project lead role. Switch to Team mode for multiple roles.',
        });
        return;
      }

      const totalBudget = resolveSessionTotalBudget(session);
      const brief = session.approvedBrief ?? session.structuredBrief ?? {};
      const timeline = brief.estimatedTimeline ?? session.timelineHint ?? '4 - 6 weeks';
      const normalizedRoles = normalizeTeamRoles(
        parsed.data.roles.map((r) => ({ ...r, aiGenerated: false })),
        totalBudget,
        timeline,
      );

      const updatedSession = await prisma.$transaction(async (tx) => {
        await tx.ideaSession.update({
          where: { id: session.id },
          data: { hiringMode: parsed.data.hiringMode },
        });

        const keepIds = [];
        for (let idx = 0; idx < normalizedRoles.length; idx += 1) {
          const roleData = normalizedRoles[idx];
          const existingId = parsed.data.roles[idx]?.id;
          const matchesExisting = existingId && session.teamRoles.some((tr) => tr.id === existingId);

          if (matchesExisting) {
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

      const saved = await prisma.freelancerMatch.upsert({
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
          availabilityScore: scored?.availabilityScore ?? 85,
          matchedSkills: scored?.matchedSkills ?? [],
          missingSkills: scored?.missingSkills ?? [],
          explanation:
            scored?.explanation ??
            `Selected directly by client for ${targetRole?.title ?? session.title}.`,
          fitHighlights: scored?.fitHighlights ?? ['Client selected from directory'],
          rateFitSummary: scored?.rateFitSummary ?? 'Rate aligned with project scope',
          availabilitySummary: scored?.availabilitySummary ?? 'Available',
          aiProvider: 'client-directory',
          status: parsed.data.status,
        },
        update: {
          teamRoleId: targetRole?.id ?? existing?.teamRoleId ?? null,
          roleTitle: targetRole?.title ?? existing?.roleTitle ?? null,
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
              }
            : {}),
        },
        include: {
          teamRole: true,
          freelancerProfile: true,
          freelancerUser: { select: { id: true, fullName: true } },
          conversation: { select: { id: true } },
        },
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
      const existing = await tx.freelancerMatch.findMany({
        where: { ideaSessionId: session.id },
        select: { id: true, freelancerProfileId: true, status: true, teamRoleId: true },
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
          where: { id: { in: staleSuggestedIds } },
        });
      }

      for (const match of result.matches) {
        const prior = existingByProfileId.get(match.freelancerProfileId);
        // Preserve already invited/accepted/shortlisted freelancers assigned to a different role
        const lockedToOtherRole =
          prior &&
          prior.teamRoleId &&
          targetRole &&
          prior.teamRoleId !== targetRole.id &&
          [MatchStatus.SHORTLISTED, MatchStatus.INVITED, MatchStatus.ACCEPTED].includes(prior.status);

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
      include: {
        ideaSession: { select: { clientUserId: true } },
        conversation: { select: { id: true } },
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
    if (existing.status === MatchStatus.ACCEPTED) {
      res.status(409).json({
        error: 'Freelancer already accepted this project invitation',
        conversationId: existing.conversation?.id ?? null,
      });
      return;
    }

    let nextTeamRoleId = existing.teamRoleId;
    let nextRoleTitle = existing.roleTitle;
    if (parsed.data.teamRoleId !== undefined) {
      if (parsed.data.teamRoleId) {
        const assignedRole = await prisma.projectTeamRole.findFirst({
          where: { id: parsed.data.teamRoleId, ideaSessionId: existing.ideaSessionId },
          select: { id: true, title: true },
        });
        if (!assignedRole) {
          res.status(400).json({ error: 'Selected team role does not belong to this project' });
          return;
        }
        nextTeamRoleId = assignedRole.id;
        nextRoleTitle = assignedRole.title;
      } else {
        nextTeamRoleId = null;
        nextRoleTitle = null;
      }
    }

    const updated = await prisma.freelancerMatch.update({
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

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'FREELANCER_MATCH_STATUS_UPDATED',
      entityType: 'FreelancerMatch',
      entityId: updated.id,
      metadata: { status: updated.status, freelancerUserId: updated.freelancerUserId },
      req,
    });

    if (updated.status === MatchStatus.INVITED || existing.status === MatchStatus.INVITED) {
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
          },
        },
      },
    });

    res.json({
      jobs: matches.map((m) => {
        const extracted = extractProjectBriefFields(m.ideaSession);
        return {
          matchId: m.id,
          status: m.status,
          teamRoleId: m.teamRoleId ?? null,
          roleTitle: m.teamRole?.title ?? m.roleTitle ?? null,
          hiringMode: m.ideaSession.hiringMode ?? HiringMode.SINGLE,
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
      res.status(400).json({ error: 'Action must be ACCEPT or DECLINE' });
      return;
    }

    const existing = await prisma.freelancerMatch.findUnique({
      where: { id: req.params.matchId },
      include: {
        ideaSession: { select: { id: true, clientUserId: true, title: true } },
        conversation: { select: { id: true } },
      },
    });

    if (!existing) {
      res.status(404).json({ error: 'Invitation not found' });
      return;
    }
    if (existing.freelancerUserId !== req.user.id) {
      res.status(403).json({ error: 'You do not have access to this invitation' });
      return;
    }

    if (parsed.data.action === 'ACCEPT') {
      if (existing.status !== MatchStatus.INVITED && existing.status !== MatchStatus.ACCEPTED) {
        res.status(400).json({ error: 'Only invited projects can be accepted' });
        return;
      }

      const result = await prisma.$transaction(async (tx) => {
        const updatedMatch = await tx.freelancerMatch.update({
          where: { id: existing.id },
          data: { status: MatchStatus.ACCEPTED },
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

        return { updatedMatch, conversation };
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        action: 'FREELANCER_INVITATION_ACCEPTED',
        entityType: 'FreelancerMatch',
        entityId: existing.id,
        metadata: {
          ideaSessionId: existing.ideaSession.id,
          conversationId: result.conversation.id,
        },
        req,
      });

      publishToUsers(
        [existing.ideaSession.clientUserId, existing.freelancerUserId],
        'invitation_updated',
        {
          matchId: existing.id,
          ideaSessionId: existing.ideaSession.id,
          status: MatchStatus.ACCEPTED,
          conversationId: result.conversation.id,
        },
      );

      res.json({
        status: MatchStatus.ACCEPTED,
        conversationId: result.conversation.id,
      });
      return;
    }

    if (existing.status !== MatchStatus.INVITED) {
      res.status(400).json({ error: 'Only pending invitations can be declined' });
      return;
    }

    await prisma.freelancerMatch.update({
      where: { id: existing.id },
      data: { status: MatchStatus.DECLINED },
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      action: 'FREELANCER_INVITATION_DECLINED',
      entityType: 'FreelancerMatch',
      entityId: existing.id,
      metadata: { ideaSessionId: existing.ideaSession.id },
      req,
    });

    publishToUsers(
      [existing.ideaSession.clientUserId, existing.freelancerUserId],
      'invitation_updated',
      {
        matchId: existing.id,
        ideaSessionId: existing.ideaSession.id,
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

import { Router } from 'express';
import { z } from 'zod';
import { ClientType, AvailabilityStatus, RoleType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

const clientProfileSchema = z.object({
  clientType: z.nativeEnum(ClientType),
  companyName: z.string().trim().max(120).optional().or(z.literal('')),
  industry: z.string().trim().max(100).optional().or(z.literal('')),
  website: z.string().trim().url('Website must be a valid URL').optional().or(z.literal('')),
  country: z.string().trim().min(2, 'Country is required').max(100),
  bio: z.string().trim().min(10, 'Tell freelancers a bit about your goals (min 10 chars)').max(1500),
  preferredBudgetRange: z.string().trim().max(80).optional().or(z.literal('')),
  projectPreferencesNote: z.string().trim().max(1000).optional().or(z.literal('')),
});

const freelancerProfileSchema = z.object({
  headline: z.string().trim().min(5, 'Headline must be at least 5 characters').max(140),
  bio: z.string().trim().min(20, 'Bio must be at least 20 characters').max(2000),
  skills: z.array(z.string().trim().min(1)).min(1, 'Add at least one skill').max(30),
  experienceYears: z.coerce.number().int().min(0).max(60),
  hourlyRateMin: z.coerce.number().int().min(1).max(10000),
  hourlyRateMax: z.coerce.number().int().min(1).max(10000),
  currency: z.string().trim().min(3).max(5).default('USD'),
  availabilityStatus: z.nativeEnum(AvailabilityStatus),
  weeklyHours: z.coerce.number().int().min(1).max(80),
  portfolioUrl: z.string().trim().url('Portfolio URL must be valid').optional().or(z.literal('')),
  githubUsername: z.string().trim().max(60).optional().or(z.literal('')),
  githubUrl: z.string().trim().url('GitHub URL must be valid').optional().or(z.literal('')),
  location: z.string().trim().min(2, 'Location is required').max(100),
}).refine((data) => data.hourlyRateMax >= data.hourlyRateMin, {
  message: 'Maximum hourly rate must be greater than or equal to minimum rate',
  path: ['hourlyRateMax'],
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const role = req.user!.primaryRole;

    if (!role) {
      res.status(400).json({ error: 'Select a role before accessing profile details' });
      return;
    }

    const profile =
      role === RoleType.CLIENT
        ? await prisma.clientProfile.findUnique({ where: { userId } })
        : await prisma.freelancerProfile.findUnique({ where: { userId } });

    res.json({ role, profile });
  } catch (err) {
    next(err);
  }
});

router.put('/client', requireAuth, requireRole(RoleType.CLIENT), async (req, res, next) => {
  try {
    const parsed = clientProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const userId = req.user!.id;
    const data = parsed.data;

    const profile = await prisma.clientProfile.upsert({
      where: { userId },
      create: {
        userId,
        clientType: data.clientType,
        companyName: data.companyName || null,
        industry: data.industry || null,
        website: data.website || null,
        country: data.country,
        bio: data.bio,
        preferredBudgetRange: data.preferredBudgetRange || null,
        projectPreferencesNote: data.projectPreferencesNote || null,
        isCompleted: true,
      },
      update: {
        clientType: data.clientType,
        companyName: data.companyName || null,
        industry: data.industry || null,
        website: data.website || null,
        country: data.country,
        bio: data.bio,
        preferredBudgetRange: data.preferredBudgetRange || null,
        projectPreferencesNote: data.projectPreferencesNote || null,
        isCompleted: true,
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      action: 'CLIENT_PROFILE_UPDATED',
      entityType: 'ClientProfile',
      entityId: profile.id,
      metadata: { clientType: profile.clientType },
      req,
    });

    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

router.put('/freelancer', requireAuth, requireRole(RoleType.FREELANCER), async (req, res, next) => {
  try {
    const parsed = freelancerProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const userId = req.user!.id;
    const data = parsed.data;

    const profile = await prisma.freelancerProfile.upsert({
      where: { userId },
      create: {
        userId,
        headline: data.headline,
        bio: data.bio,
        skills: data.skills,
        experienceYears: data.experienceYears,
        hourlyRateMin: data.hourlyRateMin,
        hourlyRateMax: data.hourlyRateMax,
        currency: data.currency,
        availabilityStatus: data.availabilityStatus,
        weeklyHours: data.weeklyHours,
        portfolioUrl: data.portfolioUrl || null,
        githubUsername: data.githubUsername || null,
        githubUrl: data.githubUrl || null,
        location: data.location,
        isCompleted: true,
      },
      update: {
        headline: data.headline,
        bio: data.bio,
        skills: data.skills,
        experienceYears: data.experienceYears,
        hourlyRateMin: data.hourlyRateMin,
        hourlyRateMax: data.hourlyRateMax,
        currency: data.currency,
        availabilityStatus: data.availabilityStatus,
        weeklyHours: data.weeklyHours,
        portfolioUrl: data.portfolioUrl || null,
        githubUsername: data.githubUsername || null,
        githubUrl: data.githubUrl || null,
        location: data.location,
        isCompleted: true,
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      action: 'FREELANCER_PROFILE_UPDATED',
      entityType: 'FreelancerProfile',
      entityId: profile.id,
      metadata: { skillsCount: profile.skills.length },
      req,
    });

    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

export default router;

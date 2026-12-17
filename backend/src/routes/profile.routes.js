import { Router } from 'express';
import { z } from 'zod';
import { ClientType, AvailabilityStatus, RoleType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import {
  buildDefaultFreelancerAvatarUrl,
  buildDefaultFreelancerCoverUrl,
  renderAvatarSvg,
  renderCoverSvg,
} from '../lib/avatar.js';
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

const imageFieldSchema = z
  .string()
  .trim()
  .max(1_800_000, 'Image is too large (max ~1.2MB)')
  .refine(
    (val) =>
      val === '' ||
      val.startsWith('/api/') ||
      /^https?:\/\/.+/i.test(val) ||
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val),
    { message: 'Image must be an image upload or valid http(s) URL' },
  )
  .optional()
  .or(z.literal(''));

const freelancerMediaSchema = z.object({
  avatarUrl: imageFieldSchema,
  backgroundImageUrl: imageFieldSchema,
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
  weeklyHours: z.coerce.number().int().min(0).max(80),
  portfolioUrl: z.string().trim().url('Portfolio URL must be valid').optional().or(z.literal('')),
  githubUsername: z.string().trim().max(60).optional().or(z.literal('')),
  githubUrl: z.string().trim().url('GitHub URL must be valid').optional().or(z.literal('')),
  avatarUrl: imageFieldSchema,
  backgroundImageUrl: imageFieldSchema,
  location: z.string().trim().min(2, 'Location is required').max(100),
}).refine((data) => data.hourlyRateMax >= data.hourlyRateMin, {
  message: 'Maximum hourly rate must be greater than or equal to minimum rate',
  path: ['hourlyRateMax'],
}).refine(
  (data) => data.availabilityStatus === AvailabilityStatus.UNAVAILABLE || data.weeklyHours >= 1,
  {
    message: 'Weekly hours must be at least 1 when available or partially available',
    path: ['weeklyHours'],
  },
);

router.get('/avatar/:seed', (req, res) => {
  const style = typeof req.query.style === 'string' ? req.query.style : undefined;
  const svg = renderAvatarSvg(req.params.seed, { style });
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.send(svg);
});

router.get('/cover/:seed', (req, res) => {
  const svg = renderCoverSvg(req.params.seed);
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.send(svg);
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const role = req.user.primaryRole;

    if (!role) {
      res.status(400).json({ error: 'Select a role before accessing profile details' });
      return;
    }

    const rawProfile =
      role === RoleType.CLIENT
        ? await prisma.clientProfile.findUnique({ where: { userId } })
        : await prisma.freelancerProfile.findUnique({ where: { userId } });

    const profile =
      role === RoleType.FREELANCER && rawProfile
        ? {
            ...rawProfile,
            avatarUrl: rawProfile.avatarUrl || buildDefaultFreelancerAvatarUrl(userId),
            backgroundImageUrl:
              rawProfile.backgroundImageUrl || buildDefaultFreelancerCoverUrl(userId),
          }
        : rawProfile;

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

    const userId = req.user.id;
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

    const userId = req.user.id;
    const data = parsed.data;
    const existingProfile = await prisma.freelancerProfile.findUnique({
      where: { userId },
      select: { avatarUrl: true, backgroundImageUrl: true },
    });
    const resolvedAvatarUrl =
      data.avatarUrl ||
      existingProfile?.avatarUrl ||
      buildDefaultFreelancerAvatarUrl(userId);
    const resolvedBackgroundUrl =
      data.backgroundImageUrl ||
      existingProfile?.backgroundImageUrl ||
      buildDefaultFreelancerCoverUrl(userId);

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
        avatarUrl: resolvedAvatarUrl,
        backgroundImageUrl: resolvedBackgroundUrl,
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
        avatarUrl: resolvedAvatarUrl,
        backgroundImageUrl: resolvedBackgroundUrl,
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

router.patch('/freelancer/media', requireAuth, requireRole(RoleType.FREELANCER), async (req, res, next) => {
  try {
    const parsed = freelancerMediaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const userId = req.user.id;
    const existing = await prisma.freelancerProfile.findUnique({ where: { userId } });
    if (!existing) {
      res.status(404).json({ error: 'Complete your freelancer profile before updating photos' });
      return;
    }

    const data = {};
    if (parsed.data.avatarUrl !== undefined) {
      data.avatarUrl = parsed.data.avatarUrl || buildDefaultFreelancerAvatarUrl(userId);
    }
    if (parsed.data.backgroundImageUrl !== undefined) {
      data.backgroundImageUrl =
        parsed.data.backgroundImageUrl || buildDefaultFreelancerCoverUrl(userId);
    }

    const profile = await prisma.freelancerProfile.update({
      where: { userId },
      data,
    });

    await recordAuditLog({
      actorUserId: userId,
      action: 'FREELANCER_MEDIA_UPDATED',
      entityType: 'FreelancerProfile',
      entityId: profile.id,
      metadata: {
        updatedAvatar: parsed.data.avatarUrl !== undefined,
        updatedBackground: parsed.data.backgroundImageUrl !== undefined,
      },
      req,
    });

    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

export default router;

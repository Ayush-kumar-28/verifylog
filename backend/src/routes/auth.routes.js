import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { RoleType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { buildDefaultFreelancerAvatarUrl, buildDefaultFreelancerCoverUrl } from '../lib/avatar.js';
import { requireAuth, signAccessToken } from '../middleware/auth.js';

const router = Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const selectRoleSchema = z.object({
  role: z.enum(['CLIENT', 'FREELANCER']),
});

function formatUserResponse(user) {
  const isProfileCompleted =
    user.primaryRole === RoleType.CLIENT
      ? Boolean(user.clientProfile?.isCompleted)
      : user.primaryRole === RoleType.FREELANCER
        ? Boolean(user.freelancerProfile?.isCompleted)
        : false;

  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    primaryRole: user.primaryRole,
    roles: user.roles?.map((r) => r.role) ?? (user.primaryRole ? [user.primaryRole] : []),
    isProfileCompleted,
    createdAt: user.createdAt,
  };
}

router.post('/register', async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { fullName, email, password } = parsed.data;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: { fullName, email, passwordHash },
      include: { roles: true, clientProfile: true, freelancerProfile: true },
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'USER_REGISTERED',
      entityType: 'User',
      entityId: user.id,
      metadata: { email: user.email },
      req,
    });

    const token = signAccessToken(user.id, user.email);
    res.status(201).json({
      token,
      user: formatUserResponse(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { email, password } = parsed.data;
    const user = await prisma.user.findUnique({
      where: { email },
      include: { roles: true, clientProfile: true, freelancerProfile: true },
    });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ error: 'This account is inactive' });
      return;
    }

    await recordAuditLog({
      actorUserId: user.id,
      action: 'USER_LOGGED_IN',
      entityType: 'User',
      entityId: user.id,
      req,
    });

    const token = signAccessToken(user.id, user.email);
    res.json({
      token,
      user: formatUserResponse(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/role', requireAuth, async (req, res, next) => {
  try {
    const parsed = selectRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select either CLIENT or FREELANCER' });
      return;
    }

    const userId = req.user.id;
    const selectedRole = parsed.data.role;

    const roleResult = await prisma.$transaction(async (tx) => {
      const claim = await tx.user.updateMany({
        where: { id: userId, primaryRole: null },
        data: { primaryRole: selectedRole },
      });

      if (claim.count === 0) {
        const current = await tx.user.findUnique({
          where: { id: userId },
          select: { primaryRole: true },
        });
        return { conflict: true, primaryRole: current?.primaryRole ?? null, found: Boolean(current) };
      }

      await tx.userRole.create({
        data: { userId, role: selectedRole },
      });

      if (selectedRole === RoleType.CLIENT) {
        await tx.clientProfile.create({ data: { userId } });
      } else {
        await tx.freelancerProfile.create({ data: { userId } });
      }

      const updatedUser = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: { roles: true, clientProfile: true, freelancerProfile: true },
      });
      return { conflict: false, updatedUser };
    });

    if (roleResult.conflict) {
      if (!roleResult.found) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      res.status(409).json({
        error: 'Role is already assigned for this account in v1',
        primaryRole: roleResult.primaryRole,
      });
      return;
    }

    const updatedUser = roleResult.updatedUser;

    await recordAuditLog({
      actorUserId: userId,
      action: 'ROLE_SELECTED',
      entityType: 'UserRole',
      entityId: userId,
      metadata: { role: selectedRole },
      req,
    });

    res.json({ user: formatUserResponse(updatedUser) });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: {
        roles: true,
        clientProfile: true,
        freelancerProfile: true,
      },
    });

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json({
      user: formatUserResponse(user),
      profile:
        user.primaryRole === RoleType.CLIENT
          ? user.clientProfile
          : user.primaryRole === RoleType.FREELANCER
            ? user.freelancerProfile
              ? {
                  ...user.freelancerProfile,
                  avatarUrl:
                    user.freelancerProfile.avatarUrl ||
                    buildDefaultFreelancerAvatarUrl(user.id),
                  backgroundImageUrl:
                    user.freelancerProfile.backgroundImageUrl ||
                    buildDefaultFreelancerCoverUrl(user.id),
                }
              : null
            : null,
    });
  } catch (err) {
    next(err);
  }
});

export default router;

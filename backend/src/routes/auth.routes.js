import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { RoleType } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { buildDefaultFreelancerAvatarUrl, buildDefaultFreelancerCoverUrl } from '../lib/avatar.js';
import { sendTransactionalEmail } from '../lib/mailer.js';
import { requireAuth, signAccessToken } from '../middleware/auth.js';

const router = Router();

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashOneTimeToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function createOneTimeToken(ttlMs) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  return {
    rawToken,
    tokenHash: hashOneTimeToken(rawToken),
    expiresAt: new Date(Date.now() + ttlMs),
  };
}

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

const googleAuthSchema = z.object({
  idToken: z.string().trim().min(10).optional(),
  accessToken: z.string().trim().min(10).optional(),
}).refine((d) => Boolean(d.idToken || d.accessToken), {
  message: 'Google token is required',
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(10, 'Reset token is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

const verifyEmailSchema = z.object({
  token: z.string().trim().min(10, 'Verification token is required'),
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
    avatarUrl: user.avatarUrl ?? null,
    primaryRole: user.primaryRole,
    roles: user.roles?.map((r) => r.role) ?? (user.primaryRole ? [user.primaryRole] : []),
    isProfileCompleted,
    emailVerified: Boolean(user.emailVerified),
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt,
  };
}

router.get('/config', (_req, res) => {
  res.json({
    googleEnabled: Boolean(env.googleClientId),
    googleClientId: env.googleClientId || null,
    emailVerificationRequired: env.requireEmailVerification,
  });
});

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
    const verifyToken = createOneTimeToken(24 * 60 * 60 * 1000);
    let user;
    try {
      user = await prisma.user.create({
        data: {
          fullName,
          email,
          passwordHash,
          emailVerified: false,
          emailVerificationTokenHash: verifyToken.tokenHash,
          emailVerificationExpiresAt: verifyToken.expiresAt,
        },
        include: { roles: true, clientProfile: true, freelancerProfile: true },
      });
    } catch (err) {
      if (err?.code === 'P2002') {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }
      throw err;
    }

    const verifyUrl = `${env.frontendUrl}/verify-email?token=${encodeURIComponent(verifyToken.rawToken)}`;
    let mailResult = { previewUrl: null };
    try {
      mailResult = await sendTransactionalEmail({
        to: user.email,
        subject: 'Verify your VerifyLog email address',
        text: `Welcome to VerifyLog, ${user.fullName}! Verify your email here: ${verifyUrl}`,
        html: `<p>Welcome to VerifyLog, <strong>${escapeHtml(user.fullName)}</strong>!</p><p><a href="${verifyUrl}">Verify your email address</a> (valid for 24 hours).</p>`,
        previewUrl: verifyUrl,
      });
    } catch (mailErr) {
      console.warn('[Auth:Register] Failed to send verification email:', mailErr?.message ?? mailErr);
    }

    await recordAuditLog({
      actorUserId: user.id,
      action: 'USER_REGISTERED',
      entityType: 'User',
      entityId: user.id,
      metadata: { email: user.email },
      req,
    });

    if (env.requireEmailVerification) {
      res.status(201).json({
        requiresEmailVerification: true,
        user: formatUserResponse(user),
        message: 'Account created! Please verify your email address before signing in.',
        ...(mailResult.previewUrl ? { verificationPreviewUrl: mailResult.previewUrl } : {}),
      });
      return;
    }

    const token = signAccessToken(user.id, user.email);
    res.status(201).json({
      token,
      user: formatUserResponse(user),
      ...(mailResult.previewUrl ? { verificationPreviewUrl: mailResult.previewUrl } : {}),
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

    if (!user) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!user.passwordHash) {
      res.status(401).json({
        error: 'This account uses Google sign-in. Continue with Google or set a password via Forgot Password.',
      });
      return;
    }

    if (!(await bcrypt.compare(password, user.passwordHash))) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ error: 'This account is inactive' });
      return;
    }

    if (env.requireEmailVerification && !user.emailVerified) {
      res.status(403).json({
        error: 'Please verify your email address before signing in.',
        code: 'EMAIL_NOT_VERIFIED',
      });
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

router.post('/google', async (req, res, next) => {
  try {
    if (!env.googleClientId) {
      res.status(503).json({
        error: 'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID in backend/.env and VITE_GOOGLE_CLIENT_ID in frontend/.env.',
      });
      return;
    }

    const parsed = googleAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Google token is required' });
      return;
    }

    let googleSub = '';
    let email = '';
    let fullName = '';
    let picture = '';

    if (parsed.data.idToken) {
      const verifyRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(parsed.data.idToken)}`,
      );
      if (!verifyRes.ok) {
        res.status(401).json({ error: 'Invalid Google ID token' });
        return;
      }
      const info = await verifyRes.json();
      if (info.aud !== env.googleClientId || String(info.email_verified) !== 'true' || !info.email) {
        res.status(401).json({ error: 'Google token audience or verified email check failed' });
        return;
      }
      googleSub = String(info.sub || '');
      email = String(info.email).trim().toLowerCase();
      fullName = String(info.name || email.split('@')[0]).trim();
      picture = typeof info.picture === 'string' ? info.picture : '';
    } else if (parsed.data.accessToken) {
      const tokenInfoRes = await fetch(
        `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(parsed.data.accessToken)}`,
      );
      if (!tokenInfoRes.ok) {
        res.status(401).json({ error: 'Invalid Google access token' });
        return;
      }
      const tokenInfo = await tokenInfoRes.json();
      const tokenAudience = tokenInfo.aud || tokenInfo.azp || tokenInfo.issued_to;
      if (!tokenAudience || tokenAudience !== env.googleClientId) {
        res.status(401).json({ error: 'Google access token audience mismatch' });
        return;
      }
      const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${parsed.data.accessToken}` },
      });
      if (!userInfoRes.ok) {
        res.status(401).json({ error: 'Unable to fetch Google profile' });
        return;
      }
      const info = await userInfoRes.json();
      if (!info.email || !info.email_verified) {
        res.status(401).json({ error: 'Google account must have a verified email address' });
        return;
      }
      googleSub = String(info.sub || '');
      email = String(info.email).trim().toLowerCase();
      fullName = String(info.name || email.split('@')[0]).trim();
      picture = typeof info.picture === 'string' ? info.picture : '';
    }

    if (!googleSub || !email) {
      res.status(401).json({ error: 'Google account verification failed' });
      return;
    }

    let user = await prisma.user.findFirst({
      where: {
        OR: [{ googleId: googleSub }, { email }],
      },
      include: { roles: true, clientProfile: true, freelancerProfile: true },
    });

    if (user) {
      if (!user.isActive) {
        res.status(403).json({ error: 'This account is inactive' });
        return;
      }
      try {
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            googleId: user.googleId ?? googleSub,
            avatarUrl: user.avatarUrl || picture || null,
            emailVerified: true,
            emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
            emailVerificationTokenHash: null,
            emailVerificationExpiresAt: null,
          },
          include: { roles: true, clientProfile: true, freelancerProfile: true },
        });
      } catch (err) {
        if (err?.code === 'P2002') {
          res.status(409).json({ error: 'Account conflict while linking Google credentials' });
          return;
        }
        throw err;
      }
    } else {
      try {
        user = await prisma.user.create({
          data: {
            email,
            fullName: fullName || 'VerifyLog User',
            googleId: googleSub,
            avatarUrl: picture || null,
            emailVerified: true,
            emailVerifiedAt: new Date(),
          },
          include: { roles: true, clientProfile: true, freelancerProfile: true },
        });
      } catch (err) {
        if (err?.code === 'P2002') {
          const raced = await prisma.user.findUnique({
            where: { email },
            include: { roles: true, clientProfile: true, freelancerProfile: true },
          });
          if (!raced) throw err;
          user = raced;
        } else {
          throw err;
        }
      }
    }

    await recordAuditLog({
      actorUserId: user.id,
      action: 'USER_GOOGLE_LOGIN',
      entityType: 'User',
      entityId: user.id,
      metadata: { email: user.email },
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

router.post('/verify-email', async (req, res, next) => {
  try {
    const parsed = verifyEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Verification token is required' });
      return;
    }

    const tokenHash = hashOneTimeToken(parsed.data.token);
    const user = await prisma.user.findFirst({
      where: {
        emailVerificationTokenHash: tokenHash,
        emailVerificationExpiresAt: { gt: new Date() },
      },
      include: { roles: true, clientProfile: true, freelancerProfile: true },
    });

    if (!user) {
      res.status(400).json({ error: 'Verification link is invalid or has expired.' });
      return;
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        emailVerifiedAt: new Date(),
        emailVerificationTokenHash: null,
        emailVerificationExpiresAt: null,
      },
      include: { roles: true, clientProfile: true, freelancerProfile: true },
    });

    await recordAuditLog({
      actorUserId: updated.id,
      action: 'EMAIL_VERIFIED',
      entityType: 'User',
      entityId: updated.id,
      req,
    });

    res.json({
      verified: true,
      user: formatUserResponse(updated),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/resend-verification', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, email: true, fullName: true, emailVerified: true },
    });
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (user.emailVerified) {
      res.json({ sent: false, alreadyVerified: true });
      return;
    }

    const verifyToken = createOneTimeToken(24 * 60 * 60 * 1000);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerificationTokenHash: verifyToken.tokenHash,
        emailVerificationExpiresAt: verifyToken.expiresAt,
      },
    });

    const verifyUrl = `${env.frontendUrl}/verify-email?token=${encodeURIComponent(verifyToken.rawToken)}`;
    let mailResult = { previewUrl: null };
    try {
      mailResult = await sendTransactionalEmail({
        to: user.email,
        subject: 'Verify your VerifyLog email address',
        text: `Hi ${user.fullName}, verify your VerifyLog email here: ${verifyUrl}`,
        html: `<p>Hi <strong>${escapeHtml(user.fullName)}</strong>,</p><p><a href="${verifyUrl}">Verify your email address</a> (valid for 24 hours).</p>`,
        previewUrl: verifyUrl,
      });
    } catch (mailErr) {
      console.warn('[Auth:ResendVerification] Failed to send email:', mailErr?.message ?? mailErr);
      res.status(502).json({ error: 'Failed to send verification email. Please try again later.' });
      return;
    }

    res.json({
      sent: true,
      ...(mailResult.previewUrl ? { previewUrl: mailResult.previewUrl } : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid email is required' });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { id: true, email: true, fullName: true, isActive: true },
    });

    let previewUrl = null;
    if (user && user.isActive) {
      const resetToken = createOneTimeToken(60 * 60 * 1000);
      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: resetToken.tokenHash,
          passwordResetExpiresAt: resetToken.expiresAt,
        },
      });

      const resetUrl = `${env.frontendUrl}/reset-password?token=${encodeURIComponent(resetToken.rawToken)}`;
      try {
        const mailResult = await sendTransactionalEmail({
          to: user.email,
          subject: 'Reset your VerifyLog password',
          text: `Hi ${user.fullName}, reset your password using this link (valid for 1 hour): ${resetUrl}`,
          html: `<p>Hi <strong>${escapeHtml(user.fullName)}</strong>,</p><p><a href="${resetUrl}">Reset your VerifyLog password</a> (valid for 1 hour).</p>`,
          previewUrl: resetUrl,
        });
        previewUrl = mailResult.previewUrl;
      } catch (mailErr) {
        console.warn('[Auth:ForgotPassword] Failed to send reset email:', mailErr?.message ?? mailErr);
      }

      await recordAuditLog({
        actorUserId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'User',
        entityId: user.id,
        req,
      });
    }

    res.json({
      sent: true,
      message: 'If an account matches that email, a password reset link has been sent.',
      ...(previewUrl ? { previewUrl } : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Valid reset token and password are required',
      });
      return;
    }

    const tokenHash = hashOneTimeToken(parsed.data.token);
    const user = await prisma.user.findFirst({
      where: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { gt: new Date() },
      },
      select: { id: true },
    });

    if (!user) {
      res.status(400).json({ error: 'Password reset link is invalid or has expired.' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
      },
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'User',
      entityId: user.id,
      req,
    });

    res.json({ reset: true });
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

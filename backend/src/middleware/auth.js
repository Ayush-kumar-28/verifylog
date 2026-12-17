import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';

export function signAccessToken(userId, email) {
  return jwt.sign({ sub: userId, email }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }

  if (typeof decoded?.sub !== 'string' || !decoded.sub.trim()) {
    res.status(401).json({ error: 'Invalid session token subject' });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: { roles: true },
    });

    if (!user || !user.isActive) {
      res.status(401).json({ error: 'Invalid or inactive account' });
      return;
    }

    const requestPath = (req.originalUrl || req.path || '').split('?')[0];
    const allowedUnverifiedPaths = ['/api/auth/me', '/api/auth/resend-verification'];
    if (
      env.requireEmailVerification &&
      !user.emailVerified &&
      !allowedUnverifiedPaths.includes(requestPath)
    ) {
      res.status(403).json({
        error: 'Please verify your email address before accessing your workspace.',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      primaryRole: user.primaryRole,
      roles: user.roles.map((r) => r.role),
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const hasRole =
      (req.user.primaryRole && allowedRoles.includes(req.user.primaryRole)) ||
      req.user.roles.some((r) => allowedRoles.includes(r));

    if (!hasRole) {
      res.status(403).json({
        error: 'Access denied for your current role',
        requiredRoles: allowedRoles,
      });
      return;
    }

    next();
  };
}

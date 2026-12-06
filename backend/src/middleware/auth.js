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
  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: { roles: true },
    });

    if (!user || !user.isActive) {
      res.status(401).json({ error: 'Invalid or inactive account' });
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
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token' });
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

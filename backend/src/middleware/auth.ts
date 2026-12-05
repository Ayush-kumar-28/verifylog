import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { RoleType } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  primaryRole: RoleType | null;
  roles: RoleType[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface JwtPayload {
  sub: string;
  email: string;
}

export function signAccessToken(userId: string, email: string): string {
  return jwt.sign({ sub: userId, email }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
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

export function requireRole(...allowedRoles: RoleType[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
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

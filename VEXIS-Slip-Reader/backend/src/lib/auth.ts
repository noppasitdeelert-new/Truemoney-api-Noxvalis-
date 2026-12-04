import jwt, { type SignOptions } from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { env } from '../config/env.js';
import { unauthorized } from './errors.js';

export interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
  name: string;
}

export function signAccessToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    issuer: 'vexis',
    audience: 'vexis-web',
  });
}

export function verifyAccessToken(token: string): JwtPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, {
      issuer: 'vexis',
      audience: 'vexis-web',
    });
    if (typeof decoded === 'string' || !decoded.sub) throw new Error('invalid payload');
    return {
      sub: String(decoded.sub),
      email: String((decoded as jwt.JwtPayload).email ?? ''),
      role: (decoded as jwt.JwtPayload).role as Role,
      name: String((decoded as jwt.JwtPayload).name ?? ''),
    };
  } catch {
    throw unauthorized('Invalid or expired access token');
  }
}

export const ROLE_RANK: Record<Role, number> = {
  VIEWER: 1,
  ANALYST: 2,
  ADMIN: 3,
};

export function roleAtLeast(role: Role, minimum: Role): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

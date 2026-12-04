import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import { roleAtLeast, verifyAccessToken } from '../lib/auth.js';
import { sha256Hex, API_TOKEN_PREFIX } from '../lib/security.js';
import { asyncHandler } from '../lib/security.js';

const TOKEN_CACHE_TTL_MS = 10_000;
const tokenCache = new Map<string, { data: CachedToken | null; expires: number }>();

interface CachedToken {
  id: string;
  userId: string;
  role: Role;
  scopes: string[];
  rateLimitPerMin: number;
  isActive: boolean;
  expiresAt: Date | null;
}

function readBearer(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header) return undefined;
  const [scheme, value] = header.split(' ');
  if (!value || scheme.toLowerCase() !== 'bearer') return undefined;
  return value.trim();
}

async function resolveApiToken(rawToken: string) {
  const hash = sha256Hex(rawToken);
  const cached = tokenCache.get(hash);
  if (cached && cached.expires > Date.now()) return cached.data;

  const token = await prisma.apiToken.findUnique({
    where: { tokenHash: hash },
    include: { user: { select: { id: true, role: true, isActive: true } } },
  });

  const data: CachedToken | null =
    token && token.user.isActive
      ? {
          id: token.id,
          userId: token.userId,
          role: token.user.role,
          scopes: token.scopes,
          rateLimitPerMin: token.rateLimitPerMin,
          isActive: token.isActive,
          expiresAt: token.expiresAt,
        }
      : null;

  tokenCache.set(hash, { data, expires: Date.now() + TOKEN_CACHE_TTL_MS });
  return data;
}

export const authenticate = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const bearer = readBearer(req);
  if (!bearer) throw unauthorized('Missing Authorization: Bearer <token> header');

  if (bearer.startsWith(API_TOKEN_PREFIX)) {
    const token = await resolveApiToken(bearer);
    if (!token) throw unauthorized('Invalid API token');
    if (!token.isActive || (token.expiresAt && token.expiresAt.getTime() < Date.now())) {
      throw unauthorized('API token is disabled or expired');
    }
    req.auth = {
      type: 'api-token',
      userId: token.userId,
      role: token.role,
      scopes: token.scopes,
      apiTokenId: token.id,
      rateLimitPerMin: token.rateLimitPerMin,
    };
    // Touch lastUsedAt without blocking the request.
    prisma.apiToken
      .update({ where: { id: token.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
    return next();
  }

  const payload = verifyAccessToken(bearer);
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, isActive: true, email: true },
  });
  if (!user || !user.isActive) throw unauthorized('User account is disabled');

  req.auth = { type: 'user', userId: user.id, role: user.role, scopes: ['*'] };
  return next();
});

export function requireRole(minimum: Role) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) return next(unauthorized());
    if (!roleAtLeast(req.auth.role, minimum)) {
      return next(forbidden(`Requires ${minimum} role or higher`));
    }
    next();
  };
}

/**
 * JWT users hold "*" (effective role is checked separately).
 * API tokens must be granted the exact scope, e.g. "slips:read".
 */
export function requireScope(scope: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) return next(unauthorized());
    if (req.auth.type === 'user') return next();
    if (req.auth.scopes.includes('*') || req.auth.scopes.includes(scope)) return next();
    return next(forbidden(`API token is missing required scope: ${scope}`));
  };
}

/** Sensitive administration (users, audit trail) requires an interactive JWT session. */
export function requireSession(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) return next(unauthorized());
  if (req.auth.type !== 'user') {
    return next(forbidden('This endpoint requires a signed-in user session, not an API token'));
  }
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) return next(unauthorized());
  if (req.auth.role !== 'ADMIN') return next(forbidden('Administrator access required'));
  next();
}

/** Invalidate the cached copy of a token after revoke/update. */
export function invalidateTokenCacheByHash(tokenHash: string): void {
  tokenCache.delete(tokenHash);
}

export function invalidateTokenCache(rawToken: string): void {
  tokenCache.delete(sha256Hex(rawToken));
}

import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';

export const globalRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: env.RATE_LIMIT_GLOBAL_PER_MIN,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many requests from this IP, slow down.' },
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many failed login attempts. Try again later.' },
  },
});

/**
 * Per-API-token rate limit (configured per token, defaults to 60 req/min).
 * Uses a fixed window counter held in memory; for multi-instance deployments
 * point this at a shared Redis store (see docs/DEPLOYMENT.md).
 */
const windows = new Map<string, { count: number; resetAt: number }>();

export function tokenRateLimiter(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth || req.auth.type !== 'api-token' || !req.auth.apiTokenId) return next();

  const limit = Math.max(req.auth.rateLimitPerMin ?? 60, 1);
  const key = req.auth.apiTokenId;
  const now = Date.now();
  let entry = windows.get(key);

  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + 60_000 };
    windows.set(key, entry);
  }

  entry.count += 1;
  const remaining = Math.max(limit - entry.count, 0);
  res.setHeader('X-RateLimit-Limit', String(limit));
  res.setHeader('X-RateLimit-Remaining', String(remaining));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

  if (entry.count > limit) {
    res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
    return next(
      new AppError(429, 'RATE_LIMITED', `API token rate limit exceeded (${limit} requests/minute)`),
    );
  }
  next();
}

// Periodically drop idle windows to keep memory bounded.
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of windows) {
    if (entry.resetAt <= now) windows.delete(key);
  }
}, 5 * 60_000).unref();

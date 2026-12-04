import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import type { ActorType } from '@prisma/client';

const SKIP_PATHS = new Set(['/api/v1/health', '/api/docs', '/api/v1/openapi.json']);

export function requestTimer(req: Request, _res: Response, next: NextFunction): void {
  req.requestStartedAt = Date.now();
  next();
}

/** Persists API request logs for API-token traffic (admin visibility) and slow requests. */
export function apiRequestLogger(req: Request, res: Response, next: NextFunction): void {
  res.on('finish', () => {
    const durationMs = Date.now() - (req.requestStartedAt ?? Date.now());
    if (SKIP_PATHS.has(req.originalUrl.split('?')[0] ?? '')) return;
    if (!req.auth && res.statusCode < 400) return;

    const payload = {
      apiTokenId: req.auth?.apiTokenId ?? null,
      userId: req.auth?.userId ?? null,
      method: req.method,
      path: req.originalUrl.split('?')[0] ?? req.path,
      statusCode: res.statusCode,
      ip: req.ip ?? null,
      userAgent: (req.headers['user-agent'] ?? '').slice(0, 255) || null,
      durationMs,
    };

    prisma.apiRequestLog.create({ data: payload }).catch((err) => {
      logger.warn({ err }, 'failed to persist api request log');
    });
  });
  next();
}

export async function writeAuditLog(input: {
  actorId?: string | null;
  actorType?: ActorType;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorType: input.actorType ?? 'SYSTEM',
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: (input.metadata ?? {}) as object,
        ip: input.ip,
        userAgent: input.userAgent?.slice(0, 255),
      },
    });
  } catch (err) {
    logger.warn({ err }, 'failed to write audit log');
  }
}

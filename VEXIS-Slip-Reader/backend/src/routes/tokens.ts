import { Router } from 'express';
import { z } from 'zod';
import { prisma, toJsonSafe } from '../lib/prisma.js';
import { asyncHandler } from '../lib/security.js';
import { badRequest, notFound } from '../lib/errors.js';
import { sendOk, sendPaginated } from '../lib/http.js';
import { generateApiToken } from '../lib/security.js';
import { authenticate, requireAdmin, requireScope, invalidateTokenCacheByHash } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { writeAuditLog } from '../middleware/observability.js';

const router = Router();

const SCOPES = [
  'slips:read',
  'slips:verify',
  'slips:history',
  'statements:read',
  'statements:history',
  'accounts:read',
  'accounts:write',
  'transactions:read',
  'dashboard:read',
  'tokens:read',
  'tokens:write',
] as const;

export const AVAILABLE_SCOPES = ['*', ...SCOPES];

const createSchema = z.object({
  name: z.string().min(2).max(80),
  scopes: z
    .array(z.enum(AVAILABLE_SCOPES as [string, ...string[]]))
    .min(1)
    .max(20),
  rateLimitPerMin: z.coerce.number().int().min(1).max(10_000).default(60),
  expiresAt: z.string().datetime().optional(),
  expiresInDays: z.coerce.number().int().min(1).max(3650).optional(),
});

const updateSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  isActive: z.boolean().optional(),
  rateLimitPerMin: z.coerce.number().int().min(1).max(10_000).optional(),
  scopes: z.array(z.enum(AVAILABLE_SCOPES as [string, ...string[]])).min(1).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

router.get(
  '/',
  authenticate,
  requireAdmin,
  requireScope('tokens:read'),
  asyncHandler(async (_req, res) => {
    const tokens = await prisma.apiToken.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, email: true, name: true } },
        _count: { select: { requestLog: true } },
      },
    });

    sendPaginated(
      res,
      toJsonSafe(
        tokens.map((token) => ({
          id: token.id,
          name: token.name,
          tokenPrefix: token.tokenPrefix,
          scopes: token.scopes,
          rateLimitPerMin: token.rateLimitPerMin,
          isActive: token.isActive,
          expiresAt: token.expiresAt,
          lastUsedAt: token.lastUsedAt,
          revokedAt: token.revokedAt,
          createdAt: token.createdAt,
          owner: token.user,
          requestCount: token._count.requestLog,
        })),
      ),
      { page: 1, pageSize: tokens.length || 1, total: tokens.length },
      { availableScopes: AVAILABLE_SCOPES },
    );
  }),
);

router.post(
  '/',
  authenticate,
  requireAdmin,
  requireScope('tokens:write'),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof createSchema>;
    const { raw, hash, prefix } = generateApiToken();

    let expiresAt: Date | null = body.expiresAt ? new Date(body.expiresAt) : null;
    if (!expiresAt && body.expiresInDays) {
      expiresAt = new Date(Date.now() + body.expiresInDays * 86400_000);
    }
    if (expiresAt && expiresAt.getTime() <= Date.now()) {
      throw badRequest('expiresAt must be in the future');
    }

    const token = await prisma.apiToken.create({
      data: {
        name: body.name,
        tokenPrefix: prefix,
        tokenHash: hash,
        scopes: body.scopes,
        rateLimitPerMin: body.rateLimitPerMin,
        expiresAt,
        userId: req.auth!.userId,
      },
    });

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: 'USER',
      action: 'api_token.created',
      entityType: 'ApiToken',
      entityId: token.id,
      metadata: { name: token.name, scopes: token.scopes, prefix },
      ip: req.ip,
    });

    // The raw token is shown ONCE. Only the SHA-256 hash is stored.
    sendOk(
      res,
      {
        token: {
          id: token.id,
          name: token.name,
          tokenPrefix: token.tokenPrefix,
          scopes: token.scopes,
          rateLimitPerMin: token.rateLimitPerMin,
          expiresAt: token.expiresAt,
          createdAt: token.createdAt,
        },
        plainTextToken: raw,
        warning: 'คัดลอก Token นี้ทันที ระบบไม่สามารถแสดงซ้ำได้ (เก็บเฉพาะ hash)',
      },
      201,
    );
  }),
);

router.patch(
  '/:id',
  authenticate,
  requireAdmin,
  requireScope('tokens:write'),
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof updateSchema>;
    const token = await prisma.apiToken.findUnique({ where: { id: req.params.id } });
    if (!token) throw notFound('API token not found');

    const updated = await prisma.apiToken.update({
      where: { id: token.id },
      data: {
        name: body.name,
        isActive: body.isActive,
        rateLimitPerMin: body.rateLimitPerMin,
        scopes: body.scopes,
        expiresAt:
          body.expiresAt === undefined
            ? undefined
            : body.expiresAt === null
              ? null
              : new Date(body.expiresAt),
      },
    });

    invalidateTokenCacheByHash(updated.tokenHash);

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: 'USER',
      action: 'api_token.updated',
      entityType: 'ApiToken',
      entityId: token.id,
      metadata: { fields: Object.keys(body) },
      ip: req.ip,
    });

    sendOk(res, toJsonSafe(updated));
  }),
);

router.delete(
  '/:id',
  authenticate,
  requireAdmin,
  requireScope('tokens:write'),
  asyncHandler(async (req, res) => {
    const token = await prisma.apiToken.findUnique({ where: { id: req.params.id } });
    if (!token) throw notFound('API token not found');

    const revoked = await prisma.apiToken.update({
      where: { id: token.id },
      data: { isActive: false, revokedAt: new Date() },
    });

    invalidateTokenCacheByHash(revoked.tokenHash);

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: 'USER',
      action: 'api_token.revoked',
      entityType: 'ApiToken',
      entityId: token.id,
      metadata: { name: token.name, prefix: token.tokenPrefix },
      ip: req.ip,
    });

    sendOk(res, { id: revoked.id, revokedAt: revoked.revokedAt, isActive: revoked.isActive });
  }),
);

export default router;

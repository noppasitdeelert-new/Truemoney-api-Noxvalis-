import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma, toJsonSafe } from '../lib/prisma.js';
import { asyncHandler } from '../lib/security.js';
import { sendPaginated } from '../lib/http.js';
import { authenticate, requireAdmin, requireSession } from '../middleware/auth.js';
import { parsePagination } from '../middleware/validate.js';

const router = Router();

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  action: z.string().max(80).optional(),
  entityType: z.string().max(60).optional(),
  q: z.string().max(200).optional(),
});

router.get(
  '/',
  authenticate,
  requireAdmin,
  requireSession,
  asyncHandler(async (req, res) => {
    const query = querySchema.parse(req.query);
    const { page, pageSize, skip, take } = parsePagination(query as Record<string, unknown>);

    const where: Prisma.AuditLogWhereInput = {
      ...(query.action ? { action: { contains: query.action, mode: 'insensitive' } } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.q
        ? {
            OR: [
              { action: { contains: query.q, mode: 'insensitive' } },
              { entityId: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: { actor: { select: { id: true, email: true, name: true } } },
      }),
      prisma.auditLog.count({ where }),
    ]);

    sendPaginated(res, toJsonSafe(items), { page, pageSize, total });
  }),
);

export default router;

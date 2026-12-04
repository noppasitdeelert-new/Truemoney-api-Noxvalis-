import { Router } from 'express';
import { z } from 'zod';
import { Prisma, TransactionStatus } from '@prisma/client';
import { prisma, toJsonSafe } from '../lib/prisma.js';
import { asyncHandler } from '../lib/security.js';
import { notFound } from '../lib/errors.js';
import { sendOk, sendPaginated } from '../lib/http.js';
import { authenticate, requireScope } from '../middleware/auth.js';
import { parsePagination } from '../middleware/validate.js';

const router = Router();

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  status: z.string().optional(),
  q: z.string().max(200).optional(),
  provider: z.string().max(60).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

router.get(
  '/',
  authenticate,
  requireScope('transactions:read'),
  asyncHandler(async (req, res) => {
    const query = querySchema.parse(req.query);
    const { page, pageSize, skip, take } = parsePagination(query as Record<string, unknown>);

    const statuses = query.status
      ? (query.status.split(',').map((s) => s.trim().toUpperCase()) as TransactionStatus[])
      : [];

    const where: Prisma.TransactionWhereInput = {
      ...(statuses.length ? { status: { in: statuses } } : {}),
      ...(query.provider ? { provider: query.provider } : {}),
      ...(query.from || query.to
        ? {
            occurredAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { reference: { contains: query.q, mode: 'insensitive' } },
              { providerTransactionId: { contains: query.q, mode: 'insensitive' } },
              { senderName: { contains: query.q, mode: 'insensitive' } },
              { receiverName: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip,
        take,
        include: { slips: { select: { id: true, status: true, createdAt: true } } },
      }),
      prisma.transaction.count({ where }),
    ]);

    sendPaginated(res, toJsonSafe(items), { page, pageSize, total });
  }),
);

router.get(
  '/:id',
  authenticate,
  requireScope('transactions:read'),
  asyncHandler(async (req, res) => {
    const transaction = await prisma.transaction.findUnique({
      where: { id: req.params.id },
      include: { slips: true },
    });
    if (!transaction) throw notFound('Transaction not found');
    sendOk(res, toJsonSafe(transaction));
  }),
);

export default router;

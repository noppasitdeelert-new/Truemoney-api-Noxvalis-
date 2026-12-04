import { Router } from 'express';
import { Prisma, SlipStatus } from '@prisma/client';
import { prisma, toJsonSafe } from '../lib/prisma.js';
import { asyncHandler } from '../lib/security.js';
import { sendOk } from '../lib/http.js';
import { authenticate, requireScope } from '../middleware/auth.js';
import { getProvider } from '../services/verification/providers.js';
import { env } from '../config/env.js';

const router = Router();

interface DailyRow {
  day: string;
  total: number;
  verified: number;
  duplicate: number;
  pending: number;
  rejected: number;
  amount: number;
}

router.get(
  '/summary',
  authenticate,
  requireScope('dashboard:read'),
  asyncHandler(async (_req, res) => {
    const since24h = new Date(Date.now() - 24 * 3600_000);

    const [statusCounts, totalSlips, statementTotals, statementCount, activeAccounts, activeTokens, apiRequests24h, last24hSlips, provider] =
      await Promise.all([
        prisma.slip.groupBy({ by: ['status'], _count: { _all: true } }),
        prisma.slip.count(),
        prisma.statement.aggregate({ _sum: { totalIn: true, totalOut: true, entryCount: true } }),
        prisma.statement.count(),
        prisma.receivingAccount.count({ where: { isActive: true } }),
        prisma.apiToken.count({ where: { isActive: true } }),
        prisma.apiRequestLog.count({ where: { createdAt: { gte: since24h } } }),
        prisma.slip.count({ where: { createdAt: { gte: since24h } } }),
        Promise.resolve(getProvider()),
      ]);

    const counts = Object.fromEntries(
      Object.values(SlipStatus).map((status) => [
        status,
        statusCounts.find((row) => row.status === status)?._count._all ?? 0,
      ]),
    ) as Record<SlipStatus, number>;

    sendOk(res, {
      slips: {
        total: totalSlips,
        last24h: last24hSlips,
        byStatus: counts,
      },
      statements: {
        count: statementCount,
        totalIn: Number(statementTotals._sum.totalIn ?? 0),
        totalOut: Number(statementTotals._sum.totalOut ?? 0),
        entries: statementTotals._sum.entryCount ?? 0,
      },
      accounts: { active: activeAccounts },
      api: { activeTokens, requests24h: apiRequests24h },
      provider: { name: provider.name, configured: provider.isConfigured() },
      verificationMode: env.PROVIDER_MODE,
    });
  }),
);

router.get(
  '/charts',
  authenticate,
  requireScope('dashboard:read'),
  asyncHandler(async (_req, res) => {
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    dayStart.setUTCDate(dayStart.getUTCDate() - 29);

    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    monthStart.setUTCMonth(monthStart.getUTCMonth() - 11);

    const [dailySlips, monthlySlips, dailyStatements, apiUsage, latestSlips] = await Promise.all([
      prisma.$queryRaw<DailyRow[]>(Prisma.sql`
        SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day,
               count(*)::int AS total,
               count(*) FILTER (WHERE "status" = 'VERIFIED')::int AS verified,
               count(*) FILTER (WHERE "status" = 'DUPLICATE')::int AS duplicate,
               count(*) FILTER (WHERE "status" = 'PENDING')::int AS pending,
               count(*) FILTER (WHERE "status" = 'REJECTED')::int AS rejected,
               COALESCE(sum(CASE WHEN "status" = 'VERIFIED' THEN "amount"::float8 ELSE 0 END), 0) AS amount
        FROM "slips"
        WHERE "createdAt" >= ${dayStart}
        GROUP BY 1
        ORDER BY 1 ASC
      `),
      prisma.$queryRaw<DailyRow[]>(Prisma.sql`
        SELECT to_char(date_trunc('month', "createdAt"), 'YYYY-MM') AS day,
               count(*)::int AS total,
               count(*) FILTER (WHERE "status" = 'VERIFIED')::int AS verified,
               count(*) FILTER (WHERE "status" = 'DUPLICATE')::int AS duplicate,
               count(*) FILTER (WHERE "status" = 'PENDING')::int AS pending,
               count(*) FILTER (WHERE "status" = 'REJECTED')::int AS rejected,
               COALESCE(sum(CASE WHEN "status" = 'VERIFIED' THEN "amount"::float8 ELSE 0 END), 0) AS amount
        FROM "slips"
        WHERE "createdAt" >= ${monthStart}
        GROUP BY 1
        ORDER BY 1 ASC
      `),
      prisma.$queryRaw<Array<{ day: string; in: number; out: number; count: number }>>(Prisma.sql`
        SELECT COALESCE(to_char(date_trunc('day', "occurredAt"), 'YYYY-MM-DD'), 'unknown') AS day,
               COALESCE(sum("amountIn")::float8, 0) AS in,
               COALESCE(sum("amountOut")::float8, 0) AS out,
               count(*)::int AS count
        FROM "statement_entries"
        WHERE "occurredAt" >= ${dayStart}
        GROUP BY 1
        ORDER BY 1 ASC
      `),
      prisma.$queryRaw<Array<{ day: string; count: number }>>(Prisma.sql`
        SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, count(*)::int AS count
        FROM "api_request_logs"
        WHERE "createdAt" >= ${dayStart}
        GROUP BY 1
        ORDER BY 1 ASC
      `),
      prisma.slip.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          id: true,
          status: true,
          amount: true,
          currency: true,
          bankName: true,
          reference: true,
          createdAt: true,
        },
      }),
    ]);

    sendOk(res, {
      daily: dailySlips,
      monthly: monthlySlips,
      statementFlow: dailyStatements,
      apiUsage,
      latestSlips: toJsonSafe(latestSlips),
    });
  }),
);

router.get(
  '/api-usage',
  authenticate,
  requireScope('dashboard:read'),
  asyncHandler(async (_req, res) => {
    const logs = await prisma.apiRequestLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        apiToken: { select: { id: true, name: true, tokenPrefix: true } },
        user: { select: { id: true, email: true } },
      },
    });

    const byToken = await prisma.apiRequestLog.groupBy({
      by: ['apiTokenId'],
      _count: { _all: true },
      orderBy: { _count: { apiTokenId: 'desc' } },
      take: 10,
    });

    sendOk(res, { logs: toJsonSafe(logs), byToken: toJsonSafe(byToken) });
  }),
);

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { Prisma, StatementStatus } from '@prisma/client';
import { prisma, toJsonSafe } from '../lib/prisma.js';
import { asyncHandler } from '../lib/security.js';
import { badRequest, notFound } from '../lib/errors.js';
import { sendOk, sendPaginated } from '../lib/http.js';
import { authenticate, requireScope } from '../middleware/auth.js';
import { parsePagination } from '../middleware/validate.js';
import { statementUpload, persistUpload } from '../middleware/upload.js';
import { parseStatementFile } from '../services/statement/index.js';
import { entriesToCsv, entriesToXlsx } from '../services/statement/export.js';
import { writeAuditLog } from '../middleware/observability.js';
import { logger } from '../lib/logger.js';

const router = Router();

const historyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  status: z.string().optional(),
  q: z.string().max(200).optional(),
});

const entriesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(500).optional(),
  q: z.string().max(200).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  minAmount: z.coerce.number().optional(),
  maxAmount: z.coerce.number().optional(),
  direction: z.enum(['IN', 'OUT']).optional(),
  duplicatesOnly: z.enum(['true', 'false']).optional(),
});

router.post(
  '/read',
  authenticate,
  requireScope('statements:read'),
  statementUpload,
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw badRequest('กรุณาอัปโหลดไฟล์ Statement (PDF, CSV หรือ XLSX)');

    const stored = await persistUpload(file, 'statement');

    let parsed: Awaited<ReturnType<typeof parseStatementFile>>;
    try {
      parsed = await parseStatementFile(file.buffer, stored.mime);
    } catch (err) {
      logger.error({ err }, 'statement parsing failed');
      const statement = await prisma.statement.create({
        data: {
          filename: stored.relativePath,
          originalName: stored.originalName,
          mime: stored.mime,
          size: stored.size,
          sha256: stored.sha256,
          status: 'FAILED',
          sourceFormat: stored.mime === 'application/pdf' ? 'pdf' : 'csv',
          parseErrors: [
            {
              rowIndex: 0,
              reason: err instanceof Error ? err.message.slice(0, 500) : 'parse error',
            },
          ],
          userId: req.auth!.type === 'user' ? req.auth!.userId : undefined,
        },
      });
      sendOk(
        res,
        {
          statement: toJsonSafe(statement),
          entries: [],
          errors: [{ rowIndex: 0, reason: 'ไม่สามารถอ่านไฟล์นี้ได้' }],
          warnings: [],
          summary: { totalIn: 0, totalOut: 0, entryCount: 0, openingBalance: null, closingBalance: null },
        },
        201,
      );
      return;
    }

    const hasWarnings = parsed.errors.length > 0 || parsed.warnings.length > 0;
    const status: StatementStatus =
      parsed.entries.length === 0 ? 'FAILED' : hasWarnings ? 'PARTIAL' : 'PARSED';

    const statement = await prisma.$transaction(async (db) => {
      const created = await db.statement.create({
        data: {
          filename: stored.relativePath,
          originalName: stored.originalName,
          mime: stored.mime,
          size: stored.size,
          sha256: stored.sha256,
          status,
          sourceFormat: parsed.sourceFormat,
          parseErrors: JSON.parse(JSON.stringify(parsed.errors)) as Prisma.InputJsonValue,
          totalIn: new Prisma.Decimal(parsed.summary.totalIn),
          totalOut: new Prisma.Decimal(parsed.summary.totalOut),
          entryCount: parsed.entries.length,
          openingBalance:
            parsed.summary.openingBalance !== null
              ? new Prisma.Decimal(parsed.summary.openingBalance)
              : null,
          closingBalance:
            parsed.summary.closingBalance !== null
              ? new Prisma.Decimal(parsed.summary.closingBalance)
              : null,
          metadata: JSON.parse(JSON.stringify({ ...parsed.metadata, warnings: parsed.warnings })) as Prisma.InputJsonValue,
          userId: req.auth!.type === 'user' ? req.auth!.userId : undefined,
        },
      });

      if (parsed.entries.length > 0) {
        await db.statementEntry.createMany({
          data: parsed.entries.map((entry) => ({
            statementId: created.id,
            rowIndex: entry.rowIndex,
            occurredAt: entry.occurredAt,
            dateText: entry.dateText,
            timeText: entry.timeText,
            description: entry.description,
            amountIn: entry.amountIn !== null ? new Prisma.Decimal(entry.amountIn) : null,
            amountOut: entry.amountOut !== null ? new Prisma.Decimal(entry.amountOut) : null,
            balance: entry.balance !== null ? new Prisma.Decimal(entry.balance) : null,
            direction: entry.direction,
            raw: JSON.parse(JSON.stringify(entry.raw)) as Prisma.InputJsonValue,
            parseWarning: entry.parseWarning,
            isPossibleDuplicate: entry.isPossibleDuplicate,
            duplicateOfEntryId: null,
            groupKey: entry.groupKey,
          })),
        });
      }

      return created;
    });

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: req.auth!.type === 'user' ? 'USER' : 'API_TOKEN',
      action: 'statement.read',
      entityType: 'Statement',
      entityId: statement.id,
      metadata: {
        entries: parsed.entries.length,
        status,
        sourceFormat: parsed.sourceFormat,
        sha256: stored.sha256,
      },
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    sendOk(
      res,
      {
        statement: toJsonSafe(statement),
        entries: toJsonSafe(parsed.entries),
        errors: parsed.errors,
        warnings: parsed.warnings,
        summary: parsed.summary,
        disclaimer:
          'Statement นี้เป็นข้อมูลที่ผู้ใช้นำเข้า ระบบไม่สามารถรับรองความถูกต้องของเอกสารต้นฉบับได้อัตโนมัติ',
      },
      201,
    );
  }),
);

router.get(
  '/history',
  authenticate,
  requireScope('statements:history'),
  asyncHandler(async (req, res) => {
    const parsed = historyQuerySchema.parse(req.query);
    const { page, pageSize, skip, take } = parsePagination(parsed as Record<string, unknown>);

    const status = parsed.status?.toUpperCase();
    const where: Prisma.StatementWhereInput = {
      ...(status && ['PENDING', 'PARSED', 'PARTIAL', 'FAILED'].includes(status)
        ? { status: status as StatementStatus }
        : {}),
      ...(parsed.q
        ? { originalName: { contains: parsed.q, mode: 'insensitive' } }
        : {}),
    };

    const [items, total, aggregate] = await Promise.all([
      prisma.statement.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      prisma.statement.count({ where }),
      prisma.statement.aggregate({
        _sum: { totalIn: true, totalOut: true, entryCount: true },
      }),
    ]);

    sendPaginated(res, toJsonSafe(items), { page, pageSize, total }, {
      totals: toJsonSafe(aggregate._sum),
    });
  }),
);

router.get(
  '/:id/export',
  authenticate,
  requireScope('statements:read'),
  asyncHandler(async (req, res) => {
    const format = String(req.query.format ?? 'csv').toLowerCase();
    if (!['csv', 'xlsx'].includes(format)) throw badRequest('format must be csv or xlsx');

    const statement = await prisma.statement.findUnique({
      where: { id: req.params.id },
      include: { entries: { orderBy: { rowIndex: 'asc' } } },
    });
    if (!statement) throw notFound('Statement not found');

    const safeName = statement.originalName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60);
    const base = `vexis-statement-${safeName || statement.id}`;

    if (format === 'csv') {
      const csv = entriesToCsv(statement.entries, { statementId: statement.id });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${base}.csv"`);
      res.send(csv);
      return;
    }

    const xlsx = await entriesToXlsx(statement.entries, {
      statementId: statement.id,
      filename: statement.originalName,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${base}.xlsx"`);
    res.send(xlsx);
  }),
);

router.get(
  '/:id',
  authenticate,
  requireScope('statements:read'),
  asyncHandler(async (req, res) => {
    const query = entriesQuerySchema.parse(req.query);
    const { page, pageSize, skip, take } = parsePagination(query as Record<string, unknown>);

    const statement = await prisma.statement.findUnique({ where: { id: req.params.id } });
    if (!statement) throw notFound('Statement not found');

    const where: Prisma.StatementEntryWhereInput = {
      statementId: statement.id,
      ...(query.direction ? { direction: query.direction } : {}),
      ...(query.duplicatesOnly === 'true' ? { isPossibleDuplicate: true } : {}),
      ...(query.q ? { description: { contains: query.q, mode: 'insensitive' } } : {}),
      ...(query.from || query.to
        ? {
            occurredAt: {
              ...(query.from ? { gte: new Date(`${query.from}T00:00:00+07:00`) } : {}),
              ...(query.to ? { lte: new Date(`${query.to}T23:59:59+07:00`) } : {}),
            },
          }
        : {}),
      ...(query.minAmount !== undefined || query.maxAmount !== undefined
        ? {
            OR: [
              {
                amountIn: {
                  ...(query.minAmount !== undefined ? { gte: new Prisma.Decimal(query.minAmount) } : {}),
                  ...(query.maxAmount !== undefined ? { lte: new Prisma.Decimal(query.maxAmount) } : {}),
                },
              },
              {
                amountOut: {
                  ...(query.minAmount !== undefined ? { gte: new Prisma.Decimal(query.minAmount) } : {}),
                  ...(query.maxAmount !== undefined ? { lte: new Prisma.Decimal(query.maxAmount) } : {}),
                },
              },
            ],
          }
        : {}),
    };

    const [entries, total, allEntries] = await Promise.all([
      prisma.statementEntry.findMany({
        where,
        orderBy: [{ occurredAt: 'asc' }, { rowIndex: 'asc' }],
        skip,
        take,
      }),
      prisma.statementEntry.count({ where }),
      prisma.statementEntry.findMany({
        where: { statementId: statement.id },
        select: { occurredAt: true, groupKey: true, amountIn: true, amountOut: true, direction: true },
        orderBy: { rowIndex: 'asc' },
      }),
    ]);

    sendPaginated(res, toJsonSafe(entries), { page, pageSize, total }, {
      statement: toJsonSafe(statement),
      groups: buildGroups(allEntries),
      duplicateCount: await prisma.statementEntry.count({
        where: { statementId: statement.id, isPossibleDuplicate: true },
      }),
      disclaimer:
        'ข้อมูล Statement มาจากไฟล์ที่ผู้ใช้อัปโหลด ระบบไม่รับรองความถูกต้องของเอกสารต้นฉบับ',
    });
  }),
);

function buildGroups(
  entries: Array<{
    occurredAt: Date | null;
    groupKey: string | null;
    amountIn: Prisma.Decimal | null;
    amountOut: Prisma.Decimal | null;
    direction: string | null;
  }>,
): {
  daily: Array<{ date: string; in: number; out: number; count: number }>;
  monthly: Array<{ month: string; in: number; out: number; count: number }>;
} {
  const daily = new Map<string, { in: number; out: number; count: number }>();
  const monthly = new Map<string, { in: number; out: number; count: number }>();

  for (const entry of entries) {
    const key = entry.groupKey ?? (entry.occurredAt ? entry.occurredAt.toISOString().slice(0, 10) : 'unknown');
    const month = key.length >= 7 ? key.slice(0, 7) : 'unknown';
    const amountIn = Number(entry.amountIn ?? 0);
    const amountOut = Number(entry.amountOut ?? 0);

    const dayBucket = daily.get(key) ?? { in: 0, out: 0, count: 0 };
    dayBucket.in += amountIn;
    dayBucket.out += amountOut;
    dayBucket.count += 1;
    daily.set(key, dayBucket);

    const monthBucket = monthly.get(month) ?? { in: 0, out: 0, count: 0 };
    monthBucket.in += amountIn;
    monthBucket.out += amountOut;
    monthBucket.count += 1;
    monthly.set(month, monthBucket);
  }

  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    daily: [...daily.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({ date, in: round(v.in), out: round(v.out), count: v.count })),
    monthly: [...monthly.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({ month, in: round(v.in), out: round(v.out), count: v.count })),
  };
}

export default router;

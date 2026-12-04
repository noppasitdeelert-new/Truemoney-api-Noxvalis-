import { Router } from 'express';
import { z } from 'zod';
import { Prisma, SlipStatus } from '@prisma/client';
import { prisma, toJsonSafe } from '../lib/prisma.js';
import { asyncHandler } from '../lib/security.js';
import { badRequest, notFound } from '../lib/errors.js';
import { sendOk, sendPaginated } from '../lib/http.js';
import { authenticate, requireScope } from '../middleware/auth.js';
import { parsePagination, validate } from '../middleware/validate.js';
import { slipUpload, persistUpload } from '../middleware/upload.js';
import { recognizeImage } from '../services/ocr/engine.js';
import { parseSlipText } from '../services/slip/parse.js';
import { verifySlip } from '../services/verification/engine.js';
import { writeAuditLog } from '../middleware/observability.js';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

const router = Router();

const SLIP_STATUSES = Object.values(SlipStatus) as [SlipStatus, ...SlipStatus[]];

const historyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  status: z.string().optional(),
  q: z.string().max(200).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  receivingAccountId: z.string().uuid().optional(),
});

router.post(
  '/read',
  authenticate,
  requireScope('slips:read'),
  slipUpload,
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw badRequest('กรุณาอัปโหลดไฟล์สลิป (multipart field "file")');

    const stored = await persistUpload(file, 'slip');
    const receivingAccountId =
      typeof req.body?.receivingAccountId === 'string' && req.body.receivingAccountId
        ? String(req.body.receivingAccountId)
        : undefined;

    interface OcrSummary {
      success: boolean;
      text?: string | null;
      confidence?: number | null;
      engine?: string;
      durationMs?: number | null;
      variant?: string | null;
      error?: string | null;
    }
    let ocr: OcrSummary = { success: false, error: 'OCR did not run', text: null, confidence: null };
    let ocrText: string | undefined;
    let parsed: ReturnType<typeof parseSlipText> | undefined;

    try {
      const result = await recognizeImage(file.buffer);
      const usable = result.text.trim().length >= 10;
      ocr = {
        success: usable,
        text: result.text,
        confidence: Math.round(result.confidence * 10) / 10,
        engine: result.engine,
        durationMs: result.durationMs,
        variant: result.variant,
      };
      if (!usable) {
        ocr = { success: false, error: 'ไม่พบข้อความที่อ่านได้จากภาพ (text too short)' };
      } else {
        ocrText = result.text;
        parsed = parseSlipText(result.text);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'unknown OCR error';
      logger.error({ err }, 'OCR failed');
      ocr = { success: false, error: `OCR engine error: ${message.slice(0, 300)}` };
    }

    const slip = await prisma.slip.create({
      data: {
        status: ocr.success ? 'UNVERIFIED' : 'OCR_FAILED',
        imagePath: stored.relativePath,
        imageMime: stored.mime,
        imageSize: stored.size,
        imageSha256: stored.sha256,
        ocrText: ocrText,
        ocrConfidence: ocr.success ? ocr.confidence : null,
        ocrEngine: ocr.success ? ocr.engine : 'tesseract.js',
        parsed: parsed ? (parsed as unknown as Prisma.InputJsonObject) : undefined,
        senderName: parsed?.senderName,
        senderAccount: parsed?.senderAccount,
        receiverName: parsed?.receiverName,
        receiverAccount: parsed?.receiverAccount,
        bankName: parsed?.bankName,
        bankCode: parsed?.bankCode,
        amount: parsed?.amount !== undefined ? new Prisma.Decimal(parsed.amount) : undefined,
        currency: parsed?.currency ?? 'THB',
        transferAt: parsed?.transferAt ? new Date(parsed.transferAt) : undefined,
        reference: parsed?.reference,
        providerTransactionId: parsed?.providerTransactionId,
        verificationNote: ocr.success
          ? 'อ่านข้อความสำเร็จ — ข้อความจากภาพไม่ถือเป็นหลักฐานการโอนเงิน'
          : ocr.error,
        receivingAccountId: receivingAccountId ?? undefined,
        userId: req.auth!.type === 'user' ? req.auth!.userId : undefined,
      },
    });

    await prisma.verificationLog.create({
      data: {
        slipId: slip.id,
        status: slip.status,
        reason: ocr.success
          ? 'OCR completed; awaiting trusted-source verification'
          : `OCR failed: ${ocr.error}`,
        provider: 'ocr',
        details: {
          confidence: ocr.success ? ocr.confidence : null,
          warnings: parsed?.warnings ?? [],
        },
      },
    });

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: req.auth!.type === 'user' ? 'USER' : 'API_TOKEN',
      action: 'slip.read',
      entityType: 'Slip',
      entityId: slip.id,
      metadata: { status: slip.status, sha256: stored.sha256 },
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    let verification: Awaited<ReturnType<typeof verifySlip>> | undefined;
    if (env.AUTO_VERIFY_ON_READ && ocr.success) {
      verification = await verifySlip({
        slipId: slip.id,
        receivingAccountId: receivingAccountId || undefined,
      });
    }

    const fresh = verification
      ? await prisma.slip.findUnique({ where: { id: slip.id } })
      : slip;

    sendOk(
      res,
      {
        slip: toJsonSafe(fresh),
        ocr: {
          success: ocr.success,
          confidence: ocr.success ? ocr.confidence ?? null : null,
          engine: ocr.engine ?? 'tesseract.js',
          durationMs: ocr.success ? ocr.durationMs ?? null : null,
          variant: ocr.variant ?? null,
          error: ocr.success ? null : (ocr.error ?? 'OCR failed'),
          text: ocrText ?? null,
        },
        parsed: parsed ?? null,
        warnings: parsed?.warnings ?? [],
        verification: verification ?? null,
        disclaimer:
          'OCR อ่านข้อความจากรูปเท่านั้น ระบบจะยืนยัน VERIFIED เฉพาะเมื่อได้รับข้อมูลธุรกรรมจากแหล่งที่เชื่อถือได้',
      },
      201,
    );
  }),
);

const verifySchema = z
  .object({
    slipId: z.string().uuid(),
    receivingAccountId: z.string().uuid().optional(),
    reference: z.string().min(4).max(120).optional(),
    providerTransactionId: z.string().min(4).max(120).optional(),
  })
  .strict();

router.post(
  '/verify',
  authenticate,
  requireScope('slips:verify'),
  validate(verifySchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof verifySchema>;
    const slip = await prisma.slip.findUnique({ where: { id: body.slipId } });
    if (!slip) throw notFound('Slip not found');

    const outcome = await verifySlip({
      slipId: body.slipId,
      receivingAccountId: body.receivingAccountId,
      reference: body.reference,
      providerTransactionId: body.providerTransactionId,
    });

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: req.auth!.type === 'user' ? 'USER' : 'API_TOKEN',
      action: 'slip.verify',
      entityType: 'Slip',
      entityId: body.slipId,
      metadata: { status: outcome.status, provider: outcome.provider },
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    const updated = await prisma.slip.findUnique({
      where: { id: body.slipId },
      include: { transaction: true, receivingAccount: true },
    });

    sendOk(res, { ...outcome, slip: toJsonSafe(updated) });
  }),
);

router.get(
  '/history',
  authenticate,
  requireScope('slips:history'),
  asyncHandler(async (req, res) => {
    const parsed = historyQuerySchema.parse(req.query);
    const { page, pageSize, skip, take } = parsePagination(parsed as Record<string, unknown>);

    const statuses = parsed.status
      ? (parsed.status
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter((s): s is SlipStatus => SLIP_STATUSES.includes(s as SlipStatus)))
      : [];

    const where: Prisma.SlipWhereInput = {
      ...(statuses.length ? { status: { in: statuses } } : {}),
      ...(parsed.receivingAccountId ? { receivingAccountId: parsed.receivingAccountId } : {}),
      ...(parsed.from || parsed.to
        ? {
            createdAt: {
              ...(parsed.from ? { gte: new Date(parsed.from) } : {}),
              ...(parsed.to ? { lte: new Date(parsed.to) } : {}),
            },
          }
        : {}),
      ...(parsed.q
        ? {
            OR: [
              { reference: { contains: parsed.q, mode: 'insensitive' } },
              { senderName: { contains: parsed.q, mode: 'insensitive' } },
              { receiverName: { contains: parsed.q, mode: 'insensitive' } },
              { bankName: { contains: parsed.q, mode: 'insensitive' } },
              { providerTransactionId: { contains: parsed.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.slip.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: {
          receivingAccount: { select: { id: true, label: true, accountNumberMasked: true } },
        },
      }),
      prisma.slip.count({ where }),
    ]);

    sendPaginated(res, toJsonSafe(items), { page, pageSize, total });
  }),
);

router.get(
  '/:id',
  authenticate,
  requireScope('slips:read'),
  asyncHandler(async (req, res) => {
    const slip = await prisma.slip.findUnique({
      where: { id: req.params.id },
      include: {
        verificationLogs: { orderBy: { createdAt: 'desc' }, take: 50 },
        transaction: true,
        receivingAccount: true,
        duplicateOf: { select: { id: true, createdAt: true, status: true } },
      },
    });
    if (!slip) throw notFound('Slip not found');
    sendOk(res, toJsonSafe(slip));
  }),
);

export default router;

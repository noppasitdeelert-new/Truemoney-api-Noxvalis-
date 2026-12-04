import { Router } from 'express';
import { z } from 'zod';
import { prisma, toJsonSafe } from '../lib/prisma.js';
import { asyncHandler, maskAccountNumber } from '../lib/security.js';
import { badRequest, notFound, providerUnavailable } from '../lib/errors.js';
import { sendOk } from '../lib/http.js';
import { authenticate, requireRole, requireScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { writeAuditLog } from '../middleware/observability.js';
import { getProvider } from '../services/verification/providers.js';

const router = Router();

const accountSchema = z.object({
  label: z.string().min(1).max(100),
  bankCode: z.string().min(2).max(20).transform((v) => v.toUpperCase()),
  bankName: z.string().min(2).max(120),
  accountName: z.string().min(2).max(150),
  accountNumber: z
    .string()
    .min(6)
    .max(30)
    .regex(/^[0-9Xx\-\s]+$/, 'เลขบัญชีต้องเป็นตัวเลข (หรือ x สำหรับเลขปิด)'),
  promptpayId: z.string().max(30).optional().nullable(),
  isPrimary: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

const updateSchema = accountSchema.partial();

router.get(
  '/',
  authenticate,
  requireScope('accounts:read'),
  asyncHandler(async (req, res) => {
    const includeInactive = String(req.query.includeInactive ?? 'false') === 'true';
    const accounts = await prisma.receivingAccount.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      include: { _count: { select: { slips: true } } },
    });
    sendOk(res, toJsonSafe(accounts));
  }),
);

router.post(
  '/',
  authenticate,
  requireRole('ANALYST'),
  requireScope('accounts:write'),
  validate(accountSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof accountSchema>;
    const normalizedNumber = body.accountNumber.replace(/[\s-]/g, '');

    const existing = await prisma.receivingAccount.findFirst({
      where: { bankCode: body.bankCode, accountNumber: normalizedNumber },
    });
    if (existing) {
      throw badRequest('บัญชีนี้มีอยู่ในระบบแล้ว (duplicate bank + account number)');
    }

    const account = await prisma.$transaction(async (db) => {
      if (body.isPrimary) {
        await db.receivingAccount.updateMany({
          where: { isPrimary: true },
          data: { isPrimary: false },
        });
      }
      return db.receivingAccount.create({
        data: {
          label: body.label,
          bankCode: body.bankCode,
          bankName: body.bankName,
          accountName: body.accountName,
          accountNumber: normalizedNumber,
          accountNumberMasked: maskAccountNumber(normalizedNumber),
          promptpayId: body.promptpayId ?? null,
          isPrimary: body.isPrimary ?? false,
          isActive: body.isActive ?? true,
        },
      });
    });

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: req.auth!.type === 'user' ? 'USER' : 'API_TOKEN',
      action: 'account.created',
      entityType: 'ReceivingAccount',
      entityId: account.id,
      metadata: { bankCode: account.bankCode, masked: account.accountNumberMasked },
      ip: req.ip,
    });

    sendOk(res, toJsonSafe(account), 201);
  }),
);

router.patch(
  '/:id',
  authenticate,
  requireRole('ANALYST'),
  requireScope('accounts:write'),
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof updateSchema>;
    const current = await prisma.receivingAccount.findUnique({ where: { id: req.params.id } });
    if (!current) throw notFound('Receiving account not found');

    const normalizedNumber = body.accountNumber?.replace(/[\s-]/g, '');

    const account = await prisma.$transaction(async (db) => {
      if (body.isPrimary) {
        await db.receivingAccount.updateMany({
          where: { isPrimary: true, NOT: { id: current.id } },
          data: { isPrimary: false },
        });
      }
      return db.receivingAccount.update({
        where: { id: current.id },
        data: {
          label: body.label,
          bankCode: body.bankCode,
          bankName: body.bankName,
          accountName: body.accountName,
          ...(normalizedNumber
            ? {
                accountNumber: normalizedNumber,
                accountNumberMasked: maskAccountNumber(normalizedNumber),
                verifiedAt: null,
                verificationNote: 'ข้อมูลบัญชีถูกแก้ไข ต้องตรวจสอบใหม่',
              }
            : {}),
          promptpayId: body.promptpayId === undefined ? undefined : body.promptpayId,
          isPrimary: body.isPrimary,
          isActive: body.isActive,
        },
      });
    });

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: req.auth!.type === 'user' ? 'USER' : 'API_TOKEN',
      action: 'account.updated',
      entityType: 'ReceivingAccount',
      entityId: account.id,
      metadata: { fields: Object.keys(body) },
      ip: req.ip,
    });

    sendOk(res, toJsonSafe(account));
  }),
);

router.delete(
  '/:id',
  authenticate,
  requireRole('ADMIN'),
  requireScope('accounts:write'),
  asyncHandler(async (req, res) => {
    const current = await prisma.receivingAccount.findUnique({ where: { id: req.params.id } });
    if (!current) throw notFound('Receiving account not found');

    // Soft-disable: existing slips keep their reference, nothing is deleted.
    const account = await prisma.receivingAccount.update({
      where: { id: current.id },
      data: { isActive: false, isPrimary: false },
    });

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: 'USER',
      action: 'account.disabled',
      entityType: 'ReceivingAccount',
      entityId: account.id,
      ip: req.ip,
    });

    sendOk(res, toJsonSafe(account));
  }),
);

router.post(
  '/:id/verify',
  authenticate,
  requireRole('ANALYST'),
  requireScope('accounts:write'),
  asyncHandler(async (req, res) => {
    const account = await prisma.receivingAccount.findUnique({ where: { id: req.params.id } });
    if (!account) throw notFound('Receiving account not found');

    const provider = getProvider();
    if (!provider.isConfigured() || !provider.checkDestination) {
      throw badRequest(
        'ผู้ให้บริการตรวจสอบยังไม่รองรับการตรวจสอบบัญชี (PROVIDER_MODE=disabled)',
      );
    }

    try {
      const result = await provider.checkDestination(account.accountNumber);
      const updated = await prisma.receivingAccount.update({
        where: { id: account.id },
        data: {
          verifiedAt: result.verified ? new Date() : null,
          verificationNote: result.reason.slice(0, 300),
        },
      });
      sendOk(res, { account: toJsonSafe(updated), check: result, provider: provider.name });
    } catch (err) {
      await prisma.receivingAccount.update({
        where: { id: account.id },
        data: {
          verifiedAt: null,
          verificationNote: `ตรวจสอบไม่สำเร็จ: ${err instanceof Error ? err.message.slice(0, 200) : 'unknown'}`,
        },
      });
      throw providerUnavailable(
        `ตรวจสอบบัญชีกับผู้ให้บริการไม่สำเร็จ: ${err instanceof Error ? err.message.slice(0, 200) : 'unknown error'}`,
      );
    }
  }),
);

export default router;

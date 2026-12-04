import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, verifyHmacSignature } from '../lib/security.js';
import { unauthorized, providerUnavailable } from '../lib/errors.js';
import { sendOk } from '../lib/http.js';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

const router = Router();

const webhookSchema = z.object({
  eventId: z.string().min(3).max(200),
  transactionId: z.string().min(3).max(120),
  reference: z.string().max(120).optional(),
  amount: z.union([z.number(), z.string()]),
  currency: z.string().max(8).default('THB'),
  status: z.enum(['SUCCESS', 'PENDING', 'FAILED', 'UNKNOWN']).default('SUCCESS'),
  occurredAt: z.string(),
  senderName: z.string().max(200).optional(),
  senderAccount: z.string().max(40).optional(),
  receiverName: z.string().max(200).optional(),
  receiverAccount: z.string().max(40).optional(),
});

/**
 * Provider → VEXIS webhook. The signature is verified over the raw request body
 * before anything is stored, and events are idempotent by (provider, eventId).
 */
router.post(
  '/:provider',
  asyncHandler(async (req, res) => {
    if (!env.PROVIDER_WEBHOOK_SECRET) {
      throw providerUnavailable('Webhook endpoint is not configured (PROVIDER_WEBHOOK_SECRET missing)');
    }

    const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody ?? Buffer.from('');
    const signature =
      (req.headers['x-vexis-signature'] as string | undefined) ??
      (req.headers['x-webhook-signature'] as string | undefined);

    if (!verifyHmacSignature(env.PROVIDER_WEBHOOK_SECRET, rawBody, signature)) {
      logger.warn({ provider: req.params.provider, ip: req.ip }, 'webhook signature rejected');
      throw unauthorized('Invalid webhook signature');
    }

    const body = webhookSchema.parse(req.body);
    const provider = String(req.params.provider).slice(0, 60);

    const existing = await prisma.webhookEvent.findUnique({
      where: { provider_externalEventId: { provider, externalEventId: body.eventId } },
    });
    if (existing) {
      sendOk(res, { idempotent: true, eventId: body.eventId });
      return;
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw unauthorized('Invalid amount in webhook payload');
    }
    const occurredAt = new Date(body.occurredAt);
    if (Number.isNaN(occurredAt.getTime())) throw unauthorized('Invalid occurredAt in webhook');

    const event = await prisma.$transaction(async (db) => {
      const created = await db.webhookEvent.create({
        data: {
          provider,
          externalEventId: body.eventId,
          signatureValid: true,
          payload: body as unknown as Prisma.InputJsonObject,
          processedAt: new Date(),
        },
      });

      await db.transaction.upsert({
        where: {
          provider_providerTransactionId: {
            provider,
            providerTransactionId: body.transactionId,
          },
        },
        create: {
          provider,
          providerTransactionId: body.transactionId,
          reference: body.reference ?? null,
          amount: new Prisma.Decimal(amount),
          currency: body.currency,
          status: body.status,
          occurredAt,
          senderName: body.senderName,
          senderAccount: body.senderAccount,
          receiverName: body.receiverName,
          receiverAccount: body.receiverAccount,
          rawPayload: body as unknown as Prisma.InputJsonObject,
        },
        update: {
          status: body.status,
          amount: new Prisma.Decimal(amount),
          rawPayload: body as unknown as Prisma.InputJsonObject,
        },
      });

      return created;
    });

    sendOk(res, { received: true, eventId: event.externalEventId }, 202);
  }),
);

export default router;

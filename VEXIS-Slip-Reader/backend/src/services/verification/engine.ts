import { Prisma, SlipStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { getProvider, type ProviderTransactionRecord } from './providers.js';

type Db = Pick<Prisma.TransactionClient, 'slip' | 'verificationLog' | 'transaction'>;

export interface VerifyOptions {
  slipId: string;
  receivingAccountId?: string;
  reference?: string;
  providerTransactionId?: string;
}

export interface VerificationOutcome {
  slipId: string;
  status: SlipStatus;
  reason: string;
  provider: string;
  transactionId: string | null;
  duplicateOfId: string | null;
  checks: Record<string, unknown>;
}

const STATUS_LABEL: Record<SlipStatus, string> = {
  VERIFIED: 'ตรวจสอบสำเร็จ',
  DUPLICATE: 'สลิปซ้ำ',
  WRONG_ACCOUNT: 'บัญชีปลายทางไม่ตรง',
  PENDING: 'รอผลจากผู้ให้บริการ',
  REJECTED: 'ถูกปฏิเสธ',
  OCR_FAILED: 'อ่านข้อความไม่สำเร็จ',
  UNVERIFIED: 'ยังไม่ยืนยัน',
};

/** Digit-only comparison; masked accounts are compared on the visible suffix. */
export function accountsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const normalize = (v: string) => v.replace(/\D/g, '');
  const one = normalize(a);
  const two = normalize(b);
  if (!one || !two) return false;
  if (one === two) return true;
  const length = Math.min(one.length, two.length);
  if (length < 6) return false;
  return one.slice(-length) === two.slice(-length);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

async function recordOutcome(
  db: Db,
  slipId: string,
  status: SlipStatus,
  reason: string,
  provider: string,
  extras: {
    transactionId?: string | null;
    duplicateOfId?: string | null;
    providerTransactionId?: string | null;
    rejectionReason?: string | null;
    checks?: Record<string, unknown>;
  } = {},
): Promise<VerificationOutcome> {
  await db.slip.update({
    where: { id: slipId },
    data: {
      status,
      verificationNote: reason,
      transactionId: extras.transactionId ?? undefined,
      duplicateOfId: extras.duplicateOfId ?? undefined,
      providerTransactionId: extras.providerTransactionId ?? undefined,
      rejectionReason: extras.rejectionReason ?? null,
    },
  });
  await db.verificationLog.create({
    data: {
      slipId,
      status,
      reason,
      provider,
      details: (extras.checks ?? {}) as Prisma.InputJsonObject,
    },
  });

  return {
    slipId,
    status,
    reason,
    provider,
    transactionId: extras.transactionId ?? null,
    duplicateOfId: extras.duplicateOfId ?? null,
    checks: extras.checks ?? {},
  };
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Verification engine.
 *
 * Rules enforced here:
 *  - OCR text alone can NEVER produce VERIFIED.
 *  - A trusted provider record must exist and match amount, destination and time.
 *  - The provider transaction id is the dedupe key (unique constraint), never the amount.
 *  - Concurrent verification of the same transaction is serialized by a unique
 *    constraint + Serializable transaction.
 */
export async function verifySlip(options: VerifyOptions): Promise<VerificationOutcome> {
  const slip = await prisma.slip.findUnique({
    where: { id: options.slipId },
    include: { receivingAccount: true },
  });

  if (!slip) {
    throw new Prisma.PrismaClientKnownRequestError('Slip not found', {
      code: 'P2025',
      clientVersion: 'vexis',
    });
  }

  const provider = getProvider();

  if (!slip.ocrText && slip.status === 'OCR_FAILED') {
    return recordOutcome(prisma, slip.id, 'OCR_FAILED', 'ไม่พบข้อความ OCR สำหรับตรวจสอบ', provider.name);
  }

  const providerTransactionId =
    options.providerTransactionId ?? slip.providerTransactionId ?? undefined;
  const reference = options.reference ?? slip.reference ?? undefined;

  const account =
    (options.receivingAccountId
      ? await prisma.receivingAccount.findUnique({ where: { id: options.receivingAccountId } })
      : slip.receivingAccount) ??
    (await prisma.receivingAccount.findFirst({
      where: { isActive: true, isPrimary: true },
    }));

  const checks: Record<string, unknown> = {
    providerTransactionId: providerTransactionId ?? null,
    reference: reference ?? null,
    receivingAccountId: account?.id ?? null,
  };

  if (!providerTransactionId && !reference) {
    return recordOutcome(
      prisma,
      slip.id,
      'UNVERIFIED',
      'ไม่มีเลขอ้างอิงจากแหล่งข้อมูลที่เชื่อถือได้ ต้องให้ผู้ใช้ตรวจสอบหรือรอข้อมูลจากผู้ให้บริการ',
      provider.name,
      { checks },
    );
  }

  if (!provider.isConfigured()) {
    return recordOutcome(
      prisma,
      slip.id,
      'UNVERIFIED',
      'ยังไม่ได้ตั้งค่าผู้ให้บริการตรวจสอบ (PROVIDER_MODE=disabled) จึงยืนยันไม่ได้จาก OCR',
      provider.name,
      { checks: { ...checks, providerConfigured: false } },
    );
  }

  let record: ProviderTransactionRecord;
  try {
    const lookup = await provider.lookup({
      providerTransactionId,
      reference,
      amount: slip.amount ? Number(slip.amount) : undefined,
      occurredAt: slip.transferAt ?? undefined,
    });

    if (!lookup.found) {
      return recordOutcome(
        prisma,
        slip.id,
        'PENDING',
        `ไม่พบธุรกรรมจากผู้ให้บริการ (${lookup.reason}) — รอการยืนยันจากแหล่งข้อมูล`,
        provider.name,
        { checks: { ...checks, found: false } },
      );
    }
    record = lookup.record;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown provider error';
    logger.warn({ err, slipId: slip.id }, 'provider lookup failed');
    return recordOutcome(
      prisma,
      slip.id,
      'PENDING',
      `ติดต่อผู้ให้บริการไม่สำเร็จ: ${message.slice(0, 200)}`,
      provider.name,
      { checks: { ...checks, error: message.slice(0, 200) } },
    );
  }

  checks.providerStatus = record.status;
  checks.providerAmount = record.amount;
  checks.providerOccurredAt = record.occurredAt.toISOString();
  checks.providerReceiverAccount = record.receiverAccount ?? null;

  if (record.status === 'FAILED') {
    return recordOutcome(prisma, slip.id, 'REJECTED', 'ผู้ให้บริการระบุว่าธุรกรรมล้มเหลว', provider.name, {
      checks,
      rejectionReason: 'PROVIDER_STATUS_FAILED',
    });
  }

  if (record.status === 'PENDING' || record.status === 'UNKNOWN') {
    return recordOutcome(
      prisma,
      slip.id,
      'PENDING',
      `ผู้ให้บริการยังไม่ยืนยันผลธุรกรรม (สถานะ ${record.status})`,
      provider.name,
      { checks },
    );
  }

  if (slip.amount !== null) {
    const slipAmount = Number(slip.amount);
    const diff = Math.abs(slipAmount - record.amount);
    checks.amountDifference = round2(diff);
    if (diff > env.AMOUNT_TOLERANCE) {
      return recordOutcome(
        prisma,
        slip.id,
        'REJECTED',
        `จำนวนเงินไม่ตรงกัน: สลิป ${slipAmount.toFixed(2)} / ผู้ให้บริการ ${record.amount.toFixed(2)}`,
        provider.name,
        { checks, rejectionReason: 'AMOUNT_MISMATCH' },
      );
    }
  } else {
    checks.amountWarning = 'สลิปไม่มีจำนวนเงินที่อ่านได้ ใช้จำนวนเงินจากผู้ให้บริการ';
  }

  // Destination account check (provider record first, then optional provider endpoint).
  if (env.VERIFY_REQUIRE_DESTINATION_ACCOUNT || account) {
    const destinationMatches = account
      ? accountsMatch(record.receiverAccount, account.accountNumber)
      : true;

    if (account && !destinationMatches) {
      return recordOutcome(
        prisma,
        slip.id,
        'WRONG_ACCOUNT',
        'บัญชีปลายทางของผู้ให้บริการไม่ตรงกับบัญชีรับเงินที่กำหนด',
        provider.name,
        { checks: { ...checks, destinationMatches: false }, rejectionReason: 'DESTINATION_MISMATCH' },
      );
    }
    checks.destinationMatches = destinationMatches;

    if (account && provider.checkDestination) {
      try {
        const destination = await provider.checkDestination(account.accountNumber);
        checks.destinationProviderCheck = destination;
        if (!destination.verified) {
          return recordOutcome(
            prisma,
            slip.id,
            'WRONG_ACCOUNT',
            `ผู้ให้บริการยืนยันบัญชีปลายทางไม่สำเร็จ: ${destination.reason}`,
            provider.name,
            { checks, rejectionReason: 'DESTINATION_PROVIDER_REJECTED' },
          );
        }
      } catch (err) {
        checks.destinationProviderCheckError = err instanceof Error ? err.message : 'unknown';
      }
    }

    if (!account && env.VERIFY_REQUIRE_DESTINATION_ACCOUNT) {
      return recordOutcome(
        prisma,
        slip.id,
        'WRONG_ACCOUNT',
        'ยังไม่ได้กำหนดบัญชีรับเงินสำหรับตรวจสอบบัญชีปลายทาง',
        provider.name,
        { checks, rejectionReason: 'DESTINATION_ACCOUNT_NOT_CONFIGURED' },
      );
    }
  }

  // Date/time check
  if (slip.transferAt) {
    const diffMinutes = Math.abs(slip.transferAt.getTime() - record.occurredAt.getTime()) / 60000;
    checks.timeDifferenceMinutes = Math.round(diffMinutes);
    if (diffMinutes > env.VERIFY_SLIP_MAX_AGE_HOURS * 60) {
      return recordOutcome(
        prisma,
        slip.id,
        'REJECTED',
        `วันเวลาธุรกรรมในสลิปไม่ตรงกับผู้ให้บริการ (ต่างกัน ${Math.round(diffMinutes)} นาที)`,
        provider.name,
        { checks, rejectionReason: 'TIME_MISMATCH' },
      );
    }
  } else {
    checks.timeWarning = 'สลิปไม่มีวันเวลา ใช้เวลาจากผู้ให้บริการ';
  }

  // Dedupe on the trusted transaction id, inside a Serializable transaction.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (db) => {
          const transaction = await db.transaction.upsert({
            where: {
              provider_providerTransactionId: {
                provider: provider.name,
                providerTransactionId: record.providerTransactionId,
              },
            },
            create: {
              provider: provider.name,
              providerTransactionId: record.providerTransactionId,
              reference: record.reference ?? reference ?? null,
              amount: new Prisma.Decimal(record.amount),
              currency: record.currency,
              status: record.status,
              senderName: record.senderName,
              senderAccount: record.senderAccount,
              receiverName: record.receiverName,
              receiverAccount: record.receiverAccount,
              occurredAt: record.occurredAt,
              rawPayload: record.raw as Prisma.InputJsonObject,
            },
            update: {
              amount: new Prisma.Decimal(record.amount),
              status: record.status,
              receiverAccount: record.receiverAccount,
            },
          });

          const owner = await db.slip.findUnique({
            where: { transactionId: transaction.id },
            select: { id: true, createdAt: true },
          });

          if (owner && owner.id !== slip.id) {
            return recordOutcome(db, slip.id, 'DUPLICATE', 'ธุรกรรมนี้ถูกใช้ตรวจสอบไปแล้ว (สลิปซ้ำ)', provider.name, {
              checks: {
                ...checks,
                duplicateOfSlipId: owner.id,
                duplicateOfCreatedAt: owner.createdAt.toISOString(),
              },
              duplicateOfId: owner.id,
              // Slip.transactionId is unique: only the original slip owns the transaction.
              providerTransactionId: record.providerTransactionId,
              rejectionReason: 'DUPLICATE_TRANSACTION',
            });
          }

          const outcome = await recordOutcome(db, slip.id, 'VERIFIED', 'ยืนยันธุรกรรมกับผู้ให้บริการสำเร็จ', provider.name, {
            checks,
            transactionId: transaction.id,
            providerTransactionId: record.providerTransactionId,
          });

          await db.transaction.update({
            where: { id: transaction.id },
            data: { verifiedAt: new Date() },
          });

          return outcome;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15_000 },
      );
    } catch (err) {
      const isRetryable =
        err instanceof Prisma.PrismaClientKnownRequestError &&
        (err.code === 'P2034' || err.code === 'P2002');

      if (isRetryable && attempt < 2) {
        await sleep(50 * (attempt + 1));
        continue;
      }

      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        // Lost the race: another slip claimed this transaction between our read and write.
        const transaction = await prisma.transaction.findUnique({
          where: {
            provider_providerTransactionId: {
              provider: provider.name,
              providerTransactionId: record.providerTransactionId,
            },
          },
        });
        const owner = transaction
          ? await prisma.slip.findFirst({ where: { transactionId: transaction.id }, select: { id: true } })
          : null;
        return recordOutcome(prisma, slip.id, 'DUPLICATE', 'ธุรกรรมนี้ถูกใช้ตรวจสอบไปแล้ว (สลิปซ้ำ)', provider.name, {
          checks,
          duplicateOfId: owner?.id ?? null,
          providerTransactionId: record.providerTransactionId,
          rejectionReason: 'DUPLICATE_TRANSACTION',
        });
      }
      throw err;
    }
  }

  return recordOutcome(prisma, slip.id, 'PENDING', 'ไม่สามารถบันทึกผลตรวจสอบได้ กรุณาลองใหม่', provider.name, {
    checks,
  });
}

export const SLIP_STATUS_THAI = STATUS_LABEL;

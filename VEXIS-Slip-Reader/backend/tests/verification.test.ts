/**
 * Verification engine tests. These require a reachable PostgreSQL database
 * (DATABASE_URL) with migrations applied — `npm test` in development.
 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { prisma } from '../src/lib/prisma.js';
import { verifySlip } from '../src/services/verification/engine.js';
import {
  __setProviderForTests,
  type ProviderTransactionRecord,
  type VerificationProvider,
  type LookupInput,
  type LookupResult,
} from '../src/services/verification/providers.js';

const RECEIVER = '1234567890';
const createdSlipIds: string[] = [];
let accountId = '';
let providerTxs: Map<string, ProviderTransactionRecord>;

const mockProvider: VerificationProvider = {
  name: 'mock-bank',
  isConfigured: () => true,
  async lookup(input: LookupInput): Promise<LookupResult> {
    const key = input.providerTransactionId ?? '';
    const record = providerTxs.get(key);
    if (!record) return { found: false, reason: 'NOT_FOUND_AT_PROVIDER' };
    return { found: true, record };
  },
};

function recordFor(
  transactionId: string,
  overrides: Partial<ProviderTransactionRecord> = {},
): ProviderTransactionRecord {
  const record: ProviderTransactionRecord = {
    providerTransactionId: transactionId,
    reference: transactionId,
    amount: 1500,
    currency: 'THB',
    status: 'SUCCESS',
    senderName: 'SOMCHAI',
    receiverName: 'VEXIS',
    receiverAccount: RECEIVER,
    occurredAt: new Date('2026-12-01T02:15:00.000Z'),
    raw: {},
    ...overrides,
  };
  providerTxs.set(transactionId, record);
  return record;
}

async function makeSlip(input: {
  providerTransactionId?: string;
  amount?: number;
  transferAt?: Date;
}): Promise<string> {
  const slip = await prisma.slip.create({
    data: {
      status: 'UNVERIFIED',
      imagePath: 'slips/test.png',
      imageMime: 'image/png',
      imageSize: 100,
      imageSha256: `test-${Math.random().toString(36).slice(2)}`,
      ocrText: 'test slip text',
      amount: new Prisma.Decimal(input.amount ?? 1500),
      transferAt: input.transferAt ?? new Date('2026-12-01T02:15:00.000Z'),
      reference: input.providerTransactionId ?? null,
      providerTransactionId: input.providerTransactionId ?? null,
      receivingAccountId: accountId,
    },
  });
  createdSlipIds.push(slip.id);
  return slip.id;
}

before(async () => {
  providerTxs = new Map();
  __setProviderForTests(mockProvider);
  const account = await prisma.receivingAccount.upsert({
    where: { bankCode_accountNumber: { bankCode: 'TST', accountNumber: RECEIVER } },
    create: {
      label: 'Test receiving account',
      bankCode: 'TST',
      bankName: 'Test Bank',
      accountName: 'VEXIS TEST',
      accountNumber: RECEIVER,
      accountNumberMasked: '******7890',
    },
    update: {},
  });
  accountId = account.id;
});

after(async () => {
  await prisma.slip.deleteMany({ where: { id: { in: createdSlipIds } } });
  await prisma.transaction.deleteMany({ where: { provider: 'mock-bank' } });
  await prisma.receivingAccount.deleteMany({ where: { bankCode: 'TST' } });
  __setProviderForTests(null);
  await prisma.$disconnect();
});

test('VERIFIED only with a matching trusted provider record', async () => {
  recordFor('TX-VERIFY-1');
  const slipId = await makeSlip({ providerTransactionId: 'TX-VERIFY-1' });

  const outcome = await verifySlip({ slipId });
  assert.equal(outcome.status, 'VERIFIED');
  assert.ok(outcome.transactionId);
});

test('a reused provider transaction is DUPLICATE, not VERIFIED', async () => {
  recordFor('TX-DUP-1');
  const first = await makeSlip({ providerTransactionId: 'TX-DUP-1' });
  const second = await makeSlip({ providerTransactionId: 'TX-DUP-1' });

  assert.equal((await verifySlip({ slipId: first })).status, 'VERIFIED');
  const duplicate = await verifySlip({ slipId: second });
  assert.equal(duplicate.status, 'DUPLICATE');
  assert.equal(duplicate.duplicateOfId, first);
});

test('same amount on a different transaction and day is NOT a duplicate', async () => {
  recordFor('TX-SAME-AMOUNT-DAY-1', { occurredAt: new Date('2026-12-01T02:15:00.000Z') });
  recordFor('TX-SAME-AMOUNT-DAY-2', { occurredAt: new Date('2026-12-02T03:00:00.000Z') });

  const first = await makeSlip({
    providerTransactionId: 'TX-SAME-AMOUNT-DAY-1',
    transferAt: new Date('2026-12-01T02:15:00.000Z'),
  });
  const second = await makeSlip({
    providerTransactionId: 'TX-SAME-AMOUNT-DAY-2',
    transferAt: new Date('2026-12-02T03:00:00.000Z'),
  });

  assert.equal((await verifySlip({ slipId: first })).status, 'VERIFIED');
  assert.equal((await verifySlip({ slipId: second })).status, 'VERIFIED');
});

test('destination mismatch yields WRONG_ACCOUNT', async () => {
  recordFor('TX-WRONG-ACCOUNT', { receiverAccount: '9999999999' });
  const slipId = await makeSlip({ providerTransactionId: 'TX-WRONG-ACCOUNT' });

  const outcome = await verifySlip({ slipId });
  assert.equal(outcome.status, 'WRONG_ACCOUNT');
});

test('amount mismatch yields REJECTED', async () => {
  recordFor('TX-AMOUNT-MISMATCH', { amount: 999.99 });
  const slipId = await makeSlip({ providerTransactionId: 'TX-AMOUNT-MISMATCH' });

  const outcome = await verifySlip({ slipId });
  assert.equal(outcome.status, 'REJECTED');
  assert.equal(outcome.reason.includes('จำนวนเงิน'), true);
});

test('unknown provider reference yields PENDING', async () => {
  const slipId = await makeSlip({ providerTransactionId: 'TX-NOT-FOUND' });
  const outcome = await verifySlip({ slipId });
  assert.equal(outcome.status, 'PENDING');
});

test('no provider (disabled) can never produce VERIFIED', async () => {
  __setProviderForTests({ name: 'disabled', isConfigured: () => false, lookup: async () => ({ found: false, reason: 'NO_PROVIDER' }) });
  const slipId = await makeSlip({ providerTransactionId: 'TX-NO-PROVIDER' });
  const outcome = await verifySlip({ slipId });
  assert.equal(outcome.status, 'UNVERIFIED');
  __setProviderForTests(mockProvider);
});

test('concurrent verification of one transaction produces one VERIFIED and one DUPLICATE', async () => {
  recordFor('TX-RACE-1');
  const first = await makeSlip({ providerTransactionId: 'TX-RACE-1' });
  const second = await makeSlip({ providerTransactionId: 'TX-RACE-1' });

  const [a, b] = await Promise.all([
    verifySlip({ slipId: first }),
    verifySlip({ slipId: second }),
  ]);
  const statuses = [a.status, b.status].sort();
  assert.deepEqual(statuses, ['DUPLICATE', 'VERIFIED']);

  const verified = a.status === 'VERIFIED' ? a : b;
  const duplicate = a.status === 'DUPLICATE' ? a : b;
  assert.ok(verified.transactionId, 'the verified slip owns the transaction');
  assert.equal(duplicate.transactionId, null);
  assert.equal(duplicate.duplicateOfId, verified.slipId);
});

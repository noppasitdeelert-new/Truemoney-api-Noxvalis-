import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSlipText, parseAmount, parseDate, parseReference } from '../src/services/slip/parse.js';

const THAI_SLIP = `ธนาคารกสิกรไทย KASIKORNBANK
โอนเงินสำเร็จ
จาก นาย สมชาย ใจดี
บัญชี 123-4-56789-0
ไปยัง ร้าน VEXIS ช็อป
บัญชี xxx-x-xx123-4
จำนวนเงิน 1,500.00 บาท
วันที่ 01/12/2569 เวลา 09:15
เลขที่อ้างอิง 2026120300123456789`;

test('parses a Thai bank slip', () => {
  const slip = parseSlipText(THAI_SLIP);
  assert.equal(slip.amount, 1500);
  assert.equal(slip.bankCode, 'KBANK');
  assert.equal(slip.reference, '2026120300123456789');
  assert.ok(slip.transferAt);
  // 2569 BE → 2026 CE, 09:15 Bangkok → 02:15 UTC
  assert.equal(slip.transferAt, '2026-12-01T02:15:00.000Z');
  assert.ok(slip.receiverAccount?.includes('123'));
});

test('parses an English slip and keeps the currency', () => {
  const slip = parseSlipText(`Siam Commercial Bank
Transfer Successful
From: MR SOMCHAI JAIDEE
To: MS VEXIS SHOP
Amount 2,350.50 THB
Date 05/12/2026 18:40
Ref No: SCB20261205000123`);
  assert.equal(slip.amount, 2350.5);
  assert.equal(slip.bankCode, 'SCB');
  assert.equal(slip.currency, 'THB');
  assert.equal(slip.reference, 'SCB20261205000123');
});

test('infers amounts when OCR drops the label but warns', () => {
  const slip = parseSlipText(`KBank\n1500.00\n01/12/2026 09:15`);
  assert.equal(slip.amount, 1500);
  assert.ok(slip.warnings.some((w) => w.includes('อนุมาน')));
});

test('never invents a reference from a date or an amount', () => {
  const refs = parseReference('วันที่ 01/12/2026 จำนวนเงิน 150.00 บาท');
  assert.equal(refs.reference, undefined);
});

test('amount parsing rejects zero and malformed values', () => {
  assert.equal(parseAmount('จำนวนเงิน 0.00 บาท').amount, undefined);
  assert.equal(parseAmount('จำนวนเงิน 999999999999.00 บาท').amount, undefined);
  assert.equal(parseAmount('จำนวนเงิน 12,345.67 บาท').amount, 12345.67);
});

test('date parsing rejects impossible calendar dates', () => {
  assert.equal(parseDate('31/02/2026 10:00').iso, undefined);
  assert.equal(parseDate('2026-02-31').iso, undefined);
});

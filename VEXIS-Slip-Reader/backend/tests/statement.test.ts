import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStatementFile } from '../src/services/statement/index.js';
import { entriesToCsv } from '../src/services/statement/export.js';

const CSV = `วันที่,เวลา,รายละเอียด,เงินเข้า,เงินออก,ยอดคงเหลือ
01/12/2026,09:15,โอนเงินเข้า KBANK,1500.00,,11500.00
01/12/2026,12:00,ชำระค่าสินค้า,,250.50,11249.50
01/12/2026,09:15,โอนเงินเข้า KBANK,1500.00,,12749.50
02/12/2026,08:30,โอนเงินเข้า KBANK,2500.00,,15249.50
03/12/2026,10:00,รายการเสีย,,
`;

test('parses a Thai CSV statement with totals, groups and duplicate flags', async () => {
  const result = await parseStatementFile(Buffer.from(CSV, 'utf8'), 'text/csv');

  assert.equal(result.sourceFormat, 'csv');
  assert.equal(result.entries.length, 4);
  assert.equal(result.summary.totalIn, 5500);
  assert.equal(result.summary.totalOut, 250.5);
  assert.equal(result.summary.entryCount, 4);
  assert.equal(result.summary.openingBalance, 10000);
  assert.equal(result.summary.closingBalance, 15249.5);

  const duplicate = result.entries.find((entry) => entry.isPossibleDuplicate);
  assert.ok(duplicate, 'the repeated 1500.00 row must be flagged');
  assert.equal(duplicate?.amountIn, 1500);
  assert.equal(duplicate?.direction, 'IN');

  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0]!.reason, /จำนวนเงิน/);
});

test('accepts English headers and a single signed amount column', async () => {
  const csv = `Date,Description,Amount
2026-12-01,Opening deposit,1000.00
2026-12-02,Card payment,-250.00`;
  const result = await parseStatementFile(Buffer.from(csv, 'utf8'), 'text/csv');

  assert.equal(result.entries.length, 2);
  assert.equal(result.entries[0]!.amountIn, 1000);
  assert.equal(result.entries[1]!.amountOut, 250);
  assert.equal(result.entries[0]!.occurredAt?.toISOString().slice(0, 10), '2026-11-30');
});

test('reports FAILED when no header row can be found', async () => {
  const result = await parseStatementFile(Buffer.from('hello\nworld\n', 'utf8'), 'text/csv');
  assert.equal(result.entries.length, 0);
  assert.equal(result.errors.length, 1);
});

test('CSV export escapes commas, quotes and keeps a BOM', () => {
  const csv = entriesToCsv(
    [
      {
        occurredAt: new Date('2026-12-01T02:15:00.000Z'),
        dateText: null,
        timeText: null,
        description: 'Transfer, "urgent"',
        amountIn: 1500,
        amountOut: null,
        balance: 11500,
        direction: 'IN',
        isPossibleDuplicate: false,
      },
    ],
    { statementId: 'test-id' },
  );
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /"Transfer, ""urgent"""/);
  assert.match(csv, /TOTAL,1500\.00/);
});

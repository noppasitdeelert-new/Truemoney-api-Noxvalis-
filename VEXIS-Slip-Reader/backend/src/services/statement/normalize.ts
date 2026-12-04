import { EntryDirection } from '@prisma/client';
import { bangkokIso, normalizeText, normalizeYear, parseDate } from '../slip/parse.js';

export interface RawEntry {
  rowIndex: number;
  dateText?: string;
  timeText?: string;
  description?: string;
  amountIn?: number;
  amountOut?: number;
  balance?: number;
  raw: Record<string, unknown>;
}

export interface NormalizedEntry {
  rowIndex: number;
  occurredAt: Date | null;
  dateText: string | null;
  timeText: string | null;
  description: string | null;
  amountIn: number | null;
  amountOut: number | null;
  balance: number | null;
  direction: EntryDirection | null;
  raw: Record<string, unknown>;
  parseWarning: string | null;
  groupKey: string | null;
}

export type ColumnKey =
  | 'date'
  | 'time'
  | 'description'
  | 'amountIn'
  | 'amountOut'
  | 'amount'
  | 'balance'
  | 'ignore';

const HEADER_ALIASES: Record<Exclude<ColumnKey, 'ignore'>, string[]> = {
  date: [
    'date', 'transactiondate', 'valuedate', 'postingdate', 'posteddate', 'วันที่', 'วันที่ทำรายการ',
    'วันที่รายการ', 'วันที', 'date/time',
  ],
  time: ['time', 'transactiontime', 'เวลา', 'เวลาทำรายการ'],
  description: [
    'description', 'details', 'detail', 'particulars', 'narrative', 'memo', 'transaction',
    'transactiondescription', 'รายละเอียด', 'รายการ', 'รายละเอียดรายการ', 'ช่องทาง', 'หมายเหตุ',
  ],
  amountIn: [
    'amountin', 'credit', 'creditamount', 'deposit', 'deposits', 'เงินเข้า', 'จำนวนเงินเข้า',
    'ฝาก', 'ยอดฝาก', 'in', 'income',
  ],
  amountOut: [
    'amountout', 'debit', 'debitamount', 'withdrawal', 'withdrawals', 'เงินออก', 'จำนวนเงินออก',
    'ถอน', 'ยอดถอน', 'out', 'expense',
  ],
  amount: ['amount', 'transactionamount', 'จำนวนเงิน', 'ยอดเงิน', 'มูลค่า'],
  balance: ['balance', 'runningbalance', 'ยอดคงเหลือ', 'คงเหลือ', 'ยอดยกมา'],
};

export function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\s_\-()/.]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .trim();
}

export function mapHeaders(headers: unknown[]): ColumnKey[] {
  return headers.map((header) => {
    const normalized = normalizeHeader(header);
    if (!normalized) return 'ignore';
    for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.some((alias) => normalizeHeader(alias) === normalized)) {
        return key as ColumnKey;
      }
    }
    for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.some((alias) => normalized.includes(normalizeHeader(alias)) && normalizeHeader(alias).length >= 4)) {
        return key as ColumnKey;
      }
    }
    return 'ignore';
  });
}

export function headerScore(row: unknown[]): number {
  const mapped = mapHeaders(row);
  const unique = new Set(mapped.filter((m) => m !== 'ignore'));
  return unique.size;
}

export function findHeaderRow(rows: unknown[][]): { index: number; columns: ColumnKey[] } | null {
  const limit = Math.min(rows.length, 20);
  let best: { index: number; columns: ColumnKey[]; score: number } | null = null;
  for (let i = 0; i < limit; i += 1) {
    const row = rows[i] ?? [];
    const score = headerScore(row);
    if (score >= 2 && (!best || score > best.score)) {
      best = { index: i, columns: mapHeaders(row), score };
    }
  }
  if (!best) return null;
  return { index: best.index, columns: best.columns };
}

/** Parses "1,234.56", "(1,234.56)", "1.234,56", "1,234.56 Dr" into a number. */
export function parseMoney(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'number') return Number.isFinite(value) ? round2(value) : undefined;
  if (value instanceof Date) return undefined;

  let text = normalizeText(String(value)).trim();
  if (!text) return undefined;
  if (/^-+$/.test(text)) return undefined;

  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (/(dr|debit)\.?$/i.test(text)) negative = true;
  if (/^-/.test(text)) negative = true;

  text = text.replace(/(dr|cr|debit|credit)\.?$/gi, '').replace(/[^\d.,-]/g, '');

  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma > lastDot && lastComma !== -1) {
    // European style: 1.234,56
    text = text.replace(/\./g, '').replace(',', '.');
  } else {
    text = text.replace(/,/g, '');
  }
  text = text.replace(/-/g, '');

  if (!/^\d+(\.\d+)?$/.test(text)) return undefined;
  const number = Number(text);
  if (!Number.isFinite(number)) return undefined;
  return round2(negative ? -number : number);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

const DIRECTION_IN_WORDS = /(deposit|credit|เงินเข้า|ฝาก|รับโอน|incoming|รับเงิน)/i;
const DIRECTION_OUT_WORDS = /(withdraw|debit|เงินออก|ถอน|โอนออก|outgoing|ชำระ|payment)/i;

export function toDateValue(value: unknown): { iso: Date | null; text: string | null } {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return { iso: value, text: value.toISOString().slice(0, 10) };
  }
  if (typeof value === 'number' && value > 20000 && value < 60000) {
    // Excel serial date
    const ms = Math.round((value - 25569) * 86400 * 1000);
    const date = new Date(ms);
    return { iso: date, text: String(value) };
  }
  const text = String(value ?? '').trim();
  if (!text) return { iso: null, text: null };

  // ISO date only
  const isoOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoOnly) {
    const built = bangkokIso(Number(isoOnly[1]), Number(isoOnly[2]), Number(isoOnly[3]));
    return { iso: built ? new Date(built) : null, text };
  }

  const parsed = parseDate(text);
  if (parsed.iso) return { iso: new Date(parsed.iso), text };
  return { iso: null, text };
}

export function combineDateAndTime(
  dateValue: unknown,
  timeValue: unknown,
): { iso: Date | null; dateText: string | null; timeText: string | null } {
  const date = toDateValue(dateValue);
  const timeText = timeValue instanceof Date
    ? timeValue.toISOString().slice(11, 19)
    : String(timeValue ?? '').trim() || null;

  let iso = date.iso;
  if (iso && timeText) {
    const match = timeText.match(/(\d{1,2})[:.](\d{2})(?::(\d{2}))?/);
    if (match) {
      const bangkok = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Bangkok',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(iso);
      const [y, m, d] = bangkok.split('-').map(Number);
      const built = bangkokIso(
        normalizeYear(y!),
        m!,
        d!,
        Number(match[1]),
        Number(match[2]),
        Number(match[3] ?? 0),
      );
      if (built) iso = new Date(built);
    }
  }

  return { iso, dateText: date.text, timeText };
}

/** Turns raw rows into normalized entries and derives debit/credit direction. */
export function normalizeEntries(rawEntries: RawEntry[]): NormalizedEntry[] {
  const entries: NormalizedEntry[] = [];
  let previousBalance: number | null = null;

  for (const raw of rawEntries) {
    let amountIn = raw.amountIn ?? null;
    let amountOut = raw.amountOut ?? null;
    let balance = raw.balance ?? null;
    let warning: string | null = null;

    if (amountIn !== null && amountIn < 0) {
      amountOut = (amountOut ?? 0) + Math.abs(amountIn);
      amountIn = null;
    }
    if (amountOut !== null && amountOut < 0) amountOut = Math.abs(amountOut);

    if (balance !== null && balance < 0) balance = Math.abs(balance);

    const directionFromWords = raw.description
      ? DIRECTION_IN_WORDS.test(raw.description)
        ? 'IN'
        : DIRECTION_OUT_WORDS.test(raw.description)
          ? 'OUT'
          : null
      : null;

    if (amountIn === null && amountOut === null) {
      warning = 'ไม่พบจำนวนเงินเข้า/ออกในรายการนี้';
    } else if (amountIn === null && amountOut === null && balance !== null && previousBalance !== null) {
      warning = 'ไม่สามารถระบุทิศทางรายการได้';
    }

    // Derive direction from the running balance when both amounts are absent/inconclusive.
    if (balance !== null && previousBalance !== null && amountIn === null && amountOut === null) {
      const delta = round2(balance - previousBalance);
      if (delta > 0) amountIn = Math.abs(delta);
      else if (delta < 0) amountOut = Math.abs(delta);
    }

    const direction: EntryDirection | null =
      amountIn !== null && amountIn !== 0
        ? 'IN'
        : amountOut !== null && amountOut !== 0
          ? 'OUT'
          : directionFromWords;

    const occurredAt = raw.dateText ? combineDateAndTime(raw.dateText, raw.timeText).iso : null;
    const groupKey = occurredAt
      ? new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Bangkok',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(occurredAt)
      : null;

    if (!occurredAt) warning = warning ?? 'ไม่พบวันที่ของรายการ';

    entries.push({
      rowIndex: raw.rowIndex,
      occurredAt,
      dateText: raw.dateText ?? null,
      timeText: raw.timeText ?? null,
      description: raw.description?.replace(/\s+/g, ' ').trim().slice(0, 500) || null,
      amountIn,
      amountOut,
      balance,
      direction,
      raw: raw.raw,
      parseWarning: warning,
      groupKey,
    });

    if (balance !== null) previousBalance = balance;
  }

  return entries;
}

/** Flags rows that repeat date + amount + description + direction inside one statement. */
export function markPossibleDuplicates<T extends NormalizedEntry>(
  entries: T[],
): Array<T & { isPossibleDuplicate: boolean; duplicateOfRowIndex: number | null }> {
  const seen = new Map<string, number>();
  return entries.map((entry) => {
    const amount = entry.amountIn ?? entry.amountOut ?? 0;
    const key = [
      entry.groupKey ?? entry.dateText ?? '',
      entry.direction ?? '',
      amount.toFixed(2),
      (entry.description ?? '').toLowerCase().slice(0, 80),
    ].join('|');

    const first = seen.get(key);
    if (first !== undefined) {
      return { ...entry, isPossibleDuplicate: true, duplicateOfRowIndex: first };
    }
    seen.set(key, entry.rowIndex);
    return { ...entry, isPossibleDuplicate: false, duplicateOfRowIndex: null };
  });
}

export function summarize(entries: NormalizedEntry[]): {
  totalIn: number;
  totalOut: number;
  openingBalance: number | null;
  closingBalance: number | null;
} {
  let totalIn = 0;
  let totalOut = 0;
  for (const entry of entries) {
    totalIn += entry.amountIn ?? 0;
    totalOut += entry.amountOut ?? 0;
  }

  const withBalance = entries.filter((e) => e.balance !== null);
  const openingBalance = withBalance.length
    ? round2(
        (withBalance[0]!.balance ?? 0) -
          (withBalance[0]!.amountIn ?? 0) +
          (withBalance[0]!.amountOut ?? 0),
      )
    : null;
  const closingBalance = withBalance.length
    ? withBalance[withBalance.length - 1]!.balance
    : null;

  return {
    totalIn: round2(totalIn),
    totalOut: round2(totalOut),
    openingBalance,
    closingBalance,
  };
}

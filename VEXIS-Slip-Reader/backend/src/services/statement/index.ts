import {
  findHeaderRow,
  markPossibleDuplicates,
  normalizeEntries,
  parseMoney,
  summarize,
  type ColumnKey,
  type NormalizedEntry,
  type RawEntry,
} from './normalize.js';
import { parseCsv, parseXlsx } from './csv.js';
import { parsePdf } from './pdf.js';
import { normalizeText } from '../slip/parse.js';

export interface StatementParseError {
  rowIndex: number;
  reason: string;
  raw?: unknown;
}

export interface StatementParseSummary {
  sourceFormat: 'csv' | 'xlsx' | 'pdf';
  entries: Array<
    NormalizedEntry & { isPossibleDuplicate: boolean; duplicateOfRowIndex: number | null }
  >;
  errors: StatementParseError[];
  warnings: string[];
  summary: {
    totalIn: number;
    totalOut: number;
    entryCount: number;
    openingBalance: number | null;
    closingBalance: number | null;
  };
  metadata: Record<string, unknown>;
}

const SKIP_ROW = /^(total|รวม|ยอดรวม|grand total|subtotal|page|หน้าที่)\b/i;
const OPENING_ROW = /(ยอดยกมา|ยกมา|opening balance|b\/f|beginning balance)/i;

function rowHasContent(row: unknown[]): boolean {
  return row.some((cell) => String(cell ?? '').trim() !== '');
}

function parseTableRows(
  rows: unknown[][],
  format: 'csv' | 'xlsx',
): { rawEntries: RawEntry[]; errors: StatementParseError[]; warnings: string[] } {
  const rawEntries: RawEntry[] = [];
  const errors: StatementParseError[] = [];
  const warnings: string[] = [];

  const header = findHeaderRow(rows);
  if (!header) {
    return {
      rawEntries: [],
      errors: [
        {
          rowIndex: 0,
          reason: 'ไม่พบแถวหัวตาราง (date / description / amount / balance) — กรุณาตรวจสอบรูปแบบไฟล์',
        },
      ],
      warnings,
    };
  }

  if (!header.columns.includes('date')) {
    warnings.push('ไม่พบคอลัมน์วันที่ (date) — รายการจะไม่มีวันที่');
  }
  if (!header.columns.includes('balance')) {
    warnings.push('ไม่พบคอลัมน์ยอดคงเหลือ (balance)');
  }
  if (
    !header.columns.includes('amountIn') &&
    !header.columns.includes('amountOut') &&
    !header.columns.includes('amount')
  ) {
    warnings.push('ไม่พบคอลัมน์จำนวนเงิน (amount in / amount out)');
  }

  const columnIndex = (key: ColumnKey): number => header.columns.indexOf(key);
  const value = (row: unknown[], key: ColumnKey): unknown => {
    const index = columnIndex(key);
    return index >= 0 ? row[index] : undefined;
  };

  for (let i = header.index + 1; i < rows.length; i += 1) {
    const row = rows[i] ?? [];
    if (!rowHasContent(row)) continue;
    const rowIndex = i + 1;

    const descriptionRaw = value(row, 'description');
    const description = descriptionRaw === undefined ? '' : String(descriptionRaw).trim();
    const dateRaw = value(row, 'date');
    const timeRaw = value(row, 'time');

    if (SKIP_ROW.test(description) && !value(row, 'amountIn') && !value(row, 'amountOut')) {
      continue;
    }

    let amountIn = parseMoney(value(row, 'amountIn'));
    let amountOut = parseMoney(value(row, 'amountOut'));

    if (amountIn === undefined && amountOut === undefined) {
      const single = parseMoney(value(row, 'amount'));
      if (single !== undefined) {
        if (single < 0) amountOut = Math.abs(single);
        else amountIn = single;
      }
    }

    const balance = parseMoney(value(row, 'balance'));

    if (amountIn === undefined && amountOut === undefined && balance === undefined) {
      if (description || dateRaw) {
        errors.push({
          rowIndex,
          reason: 'ไม่พบจำนวนเงินหรือยอดคงเหลือในแถวนี้',
          raw: row,
        });
      }
      continue;
    }

    if (OPENING_ROW.test(description)) {
      // Opening balance rows are metadata, not transactions.
      continue;
    }

    if (!dateRaw && !description) {
      errors.push({ rowIndex, reason: 'แถวไม่มีทั้งวันที่และรายละเอียด', raw: row });
      continue;
    }

    rawEntries.push({
      rowIndex,
      dateText: dateRaw === undefined ? undefined : String(dateRaw).trim(),
      timeText: timeRaw === undefined ? undefined : String(timeRaw).trim(),
      description,
      amountIn: amountIn ?? undefined,
      amountOut: amountOut ?? undefined,
      balance: balance ?? undefined,
      raw: Object.fromEntries(
        header.columns.map((key, index) => [key === 'ignore' ? `col${index}` : key, row[index] ?? null]),
      ),
    });
  }

  if (format === 'csv' && rows.length > 0) {
    warnings.push('ไฟล์ CSV: ระบบเดาตัวคั่นและหัวตารางอัตโนมัติ กรุณาตรวจสอบผลลัพธ์');
  }

  return { rawEntries, errors, warnings };
}

export async function parseStatementFile(
  buffer: Buffer,
  mime: string,
): Promise<StatementParseSummary> {
  let sourceFormat: 'csv' | 'xlsx' | 'pdf' = 'csv';
  let rawEntries: RawEntry[] = [];
  let errors: StatementParseError[] = [];
  const warnings: string[] = [];
  const metadata: Record<string, unknown> = {};

  if (mime === 'application/pdf') {
    sourceFormat = 'pdf';
    const pdf = await parsePdf(buffer);
    rawEntries = pdf.entries;
    warnings.push(...pdf.warnings);
    metadata.pages = pdf.pageCount;
    metadata.textPreview = pdf.text.slice(0, 1500);
  } else if (mime.includes('spreadsheetml') || mime === 'application/vnd.ms-excel') {
    sourceFormat = 'xlsx';
    const table = await parseXlsx(buffer);
    const parsed = parseTableRows(table.rows, 'xlsx');
    rawEntries = parsed.rawEntries;
    errors = parsed.errors;
    warnings.push(...table.warnings, ...parsed.warnings);
    metadata.sheets = table.rows.length;
  } else {
    sourceFormat = 'csv';
    const table = parseCsv(buffer);
    const parsed = parseTableRows(table.rows, 'csv');
    rawEntries = parsed.rawEntries;
    errors = parsed.errors;
    warnings.push(...table.warnings, ...parsed.warnings);
    metadata.rows = table.rows.length;
  }

  // Keep only rows we could actually date, but never silently drop money rows.
  const normalized = normalizeEntries(rawEntries);
  const withDuplicates = markPossibleDuplicates(normalized);
  const summary = summarize(normalized);

  const undated = normalized.filter((entry) => !entry.occurredAt).length;
  if (undated > 0) warnings.push(`${undated} รายการไม่มีวันที่ที่อ่านได้`);

  for (const entry of withDuplicates) {
    if (entry.isPossibleDuplicate) {
      warnings.push(`พบรายการที่อาจซ้ำกันที่แถว ${entry.rowIndex}`);
    }
  }

  metadata.normalizedEntryCount = normalized.length;

  return {
    sourceFormat,
    entries: withDuplicates,
    errors,
    warnings: [...new Set(warnings)],
    summary: {
      ...summary,
      entryCount: normalized.length,
    },
    metadata,
  };
}

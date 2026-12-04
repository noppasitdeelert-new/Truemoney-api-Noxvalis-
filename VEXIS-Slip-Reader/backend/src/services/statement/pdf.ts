import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import type { RawEntry } from './normalize.js';
import { parseMoney } from './normalize.js';
import { normalizeText } from '../slip/parse.js';

export interface PdfParseResult {
  entries: RawEntry[];
  warnings: string[];
  pageCount: number;
  text: string;
}

const DATE_PATTERNS: RegExp[] = [
  /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?/,
  /^(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?/,
  /^(\d{1,2}\s+[\u0E00-\u0E7FA-Za-z.]{2,12}\.?\s+\d{2,4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?/,
  /^(\d{1,2}\s+[A-Za-z]{3,9}\.?\s+\d{4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?/,
];

const MONEY_TOKEN = /-?\d{1,3}(?:,\d{3})*\.\d{2}(?:\s?(?:dr|cr|Dr|Cr))?/g;

const FOOTER_WORDS =
  /(รวมทั้งสิ้น|ยอดรวม|รวมเงิน|total|closing balance|ยอดยกไป|ยอดยกมา|opening balance|page \d|continued)/i;

const IN_WORDS = /(deposit|credit|เงินเข้า|ฝาก|รับโอน|incoming|รับเงิน|โอนเข้า)/i;
const OUT_WORDS = /(withdraw|debit|เงินออก|ถอน|โอนออก|outgoing|ชำระ|payment|ค่าธรรมเนียม|fee)/i;

/**
 * PDF statements have no table structure once converted to text, so this parser
 * works line by line: `date [time] description amount(s)`. It is deliberately
 * conservative: rows it cannot interpret are reported as warnings, never guessed.
 */
export async function parsePdf(buffer: Buffer): Promise<PdfParseResult> {
  const parsed = await pdfParse(buffer);
  const text = normalizeText(parsed.text ?? '');
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);

  const entries: RawEntry[] = [];
  const warnings: string[] = [];
  let previousBalance: number | null = null;
  let rowIndex = 0;

  for (const line of lines) {
    rowIndex += 1;
    if (FOOTER_WORDS.test(line) && !DATE_PATTERNS.some((p) => p.test(line))) {
      warnings.push(`ข้ามบรรทัดสรุป: ${line.slice(0, 80)}`);
      continue;
    }

    let dateText: string | undefined;
    let timeText: string | undefined;
    let rest = line;
    for (const pattern of DATE_PATTERNS) {
      const match = line.match(pattern);
      if (match) {
        dateText = match[1];
        timeText = match[2];
        rest = line.slice(match[0].length);
        break;
      }
    }
    if (!dateText) continue;

    const moneyMatches = [...rest.matchAll(MONEY_TOKEN)];
    if (moneyMatches.length === 0) {
      warnings.push(`ไม่พบจำนวนเงินในบรรทัดที่ ${rowIndex}: ${line.slice(0, 80)}`);
      continue;
    }

    const firstMoneyIndex = moneyMatches[0]!.index ?? 0;
    const description = rest.slice(0, firstMoneyIndex).replace(/\s{2,}/g, ' ').trim();

    const amounts = moneyMatches.map((m) => parseMoney(m[0])).filter((v): v is number => v !== undefined);

    let amountIn: number | undefined;
    let amountOut: number | undefined;
    let balance: number | undefined;

    if (amounts.length === 1) {
      // Only one number: treat as balance when previous balance exists, else amount.
      if (previousBalance !== null) {
        balance = Math.abs(amounts[0]!);
      } else {
        amountIn = Math.abs(amounts[0]!);
      }
    } else {
      balance = Math.abs(amounts[amounts.length - 1]!);
      const amount = Math.abs(amounts[amounts.length - 2]!);
      const signNegative = /-\s*\d/.test(moneyMatches[moneyMatches.length - 2]![0]);

      if (previousBalance !== null) {
        const delta = balance - previousBalance;
        if (Math.abs(Math.abs(delta) - amount) < 0.02) {
          if (delta >= 0) amountIn = amount;
          else amountOut = amount;
        }
      }

      if (amountIn === undefined && amountOut === undefined) {
        if (signNegative || OUT_WORDS.test(description)) amountOut = amount;
        else if (IN_WORDS.test(description)) amountIn = amount;
        else if (amounts.length >= 3) {
          // Likely debit | credit | balance with one zero column.
          const debit = Math.abs(amounts[amounts.length - 3]!);
          const credit = Math.abs(amounts[amounts.length - 2]!);
          if (debit > 0 && credit === 0) amountOut = debit;
          else if (credit > 0 && debit === 0) amountIn = credit;
        }
      }
    }

    if (balance !== undefined) previousBalance = balance;

    entries.push({
      rowIndex,
      dateText,
      timeText,
      description,
      amountIn,
      amountOut,
      balance,
      raw: { line },
    });
  }

  if (entries.length === 0) {
    warnings.push(
      'ไม่พบรายการที่อ่านได้จาก PDF — อาจเป็นไฟล์สแกน (ต้องใช้ OCR) หรือรูปแบบตารางไม่รองรับ',
    );
  }

  return { entries, warnings, pageCount: parsed.numpages ?? 0, text };
}

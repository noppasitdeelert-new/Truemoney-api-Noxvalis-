/**
 * Slip text parser — Thai + English bank transfer slips.
 *
 * IMPORTANT: this module only extracts data from OCR text. Everything it
 * produces is UNTRUSTED. Verification against a provider is handled separately
 * in services/verification and never trusts these values as proof of payment.
 */

export interface BankInfo {
  code: string;
  name: string;
}

export interface ParsedSlip {
  bankCode?: string;
  bankName?: string;
  senderName?: string;
  senderAccount?: string;
  receiverName?: string;
  receiverAccount?: string;
  amount?: number;
  currency: string;
  transferAt?: string;
  dateText?: string;
  reference?: string;
  providerTransactionId?: string;
  warnings: string[];
  rawLines: string[];
}

const THAI_DIGITS: Record<string, string> = {
  '๐': '0',
  '๑': '1',
  '๒': '2',
  '๓': '3',
  '๔': '4',
  '๕': '5',
  '๖': '6',
  '๗': '7',
  '๘': '8',
  '๙': '9',
};

export function normalizeText(text: string): string {
  return text
    .replace(/[\u0E50-\u0E59]/g, (d) => THAI_DIGITS[d] ?? d)
    .replace(/\u00A0/g, ' ')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const BANKS: Array<{ code: string; name: string; keywords: string[] }> = [
  { code: 'KBANK', name: 'Kasikornbank (KBank)', keywords: ['kbank', 'กสิกร', 'kasikorn'] },
  { code: 'SCB', name: 'Siam Commercial Bank (SCB)', keywords: ['scb', 'ไทยพาณิชย์', 'siam commercial'] },
  { code: 'BBL', name: 'Bangkok Bank (BBL)', keywords: ['bangkok bank', 'กรุงเทพ', 'bbl'] },
  { code: 'KTB', name: 'Krungthai Bank (KTB)', keywords: ['krungthai', 'กรุงไทย', 'ktb'] },
  { code: 'TTB', name: 'TTB Bank', keywords: ['ttb', 'ทหารไทย', 'ธนชาต', 'thanachart', 'tmb'] },
  { code: 'GSB', name: 'Government Savings Bank (GSB)', keywords: ['gsb', 'ออมสิน'] },
  { code: 'BAY', name: 'Bank of Ayudhya (Krungsri)', keywords: ['krungsri', 'กรุงศรี', 'ayudhya', 'bay'] },
  { code: 'KKP', name: 'Kiatnakin Phatra Bank', keywords: ['kiatnakin', 'เกียรตินาคิน', 'kkp'] },
  { code: 'BAAC', name: 'Bank for Agriculture (BAAC)', keywords: ['baac', 'ธ.ก.ส', 'เพื่อการเกษตร'] },
  { code: 'GHB', name: 'Government Housing Bank (GHB)', keywords: ['ghb', 'อาคารสงเคราะห์'] },
  { code: 'UOB', name: 'UOB Thailand', keywords: ['uob'] },
  { code: 'CIMB', name: 'CIMB Thai', keywords: ['cimb'] },
  { code: 'LHBANK', name: 'LH Bank', keywords: ['lh bank', 'แลนด์แอนด์เฮ้าส์'] },
  { code: 'TISCO', name: 'TISCO Bank', keywords: ['tisco', 'ทิสโก้'] },
  { code: 'PROMPTPAY', name: 'PromptPay', keywords: ['promptpay', 'พร้อมเพย์'] },
  { code: 'TRUEMONEY', name: 'TrueMoney Wallet', keywords: ['truemoney', 'ทรูมันนี่', 'true wallet'] },
];

const THAI_MONTHS: Record<string, number> = {
  'ม.ค.': 1, 'มกราคม': 1,
  'ก.พ.': 2, 'กุมภาพันธ์': 2,
  'มี.ค.': 3, 'มีนาคม': 3,
  'เม.ย.': 4, 'เมษายน': 4,
  'พ.ค.': 5, 'พฤษภาคม': 5,
  'มิ.ย.': 6, 'มิถุนายน': 6,
  'ก.ค.': 7, 'กรกฎาคม': 7,
  'ส.ค.': 8, 'สิงหาคม': 8,
  'ก.ย.': 9, 'กันยายน': 9,
  'ต.ค.': 10, 'ตุลาคม': 10,
  'พ.ย.': 11, 'พฤศจิกายน': 11,
  'ธ.ค.': 12, 'ธันวาคม': 12,
};

const EN_MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function detectBank(text: string): BankInfo | undefined {
  const lower = text.toLowerCase();
  for (const bank of BANKS) {
    if (bank.keywords.some((k) => lower.includes(k.toLowerCase()))) {
      return { code: bank.code, name: bank.name };
    }
  }
  return undefined;
}

export function normalizeYear(year: number): number {
  if (year > 2400) return year - 543; // Buddhist era
  if (year < 100) return 2000 + year;
  return year;
}

export function bangkokIso(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): string | undefined {
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  if (hour > 23 || minute > 59 || second > 59) return undefined;
  const pad = (n: number) => String(n).padStart(2, '0');
  const iso = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}+07:00`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  // Reject impossible calendar dates (e.g. 31 Feb) that JS would roll over.
  const check = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  if (check !== `${year}-${pad(month)}-${pad(day)}`) return undefined;
  return date.toISOString();
}

function plausibleYear(year: number): boolean {
  return year >= 1990 && year <= 2100;
}

export function parseDate(text: string): { iso?: string; text?: string } {
  const timePattern = /(?:เวลา|time)?\s*(\d{1,2})[:.](\d{2})(?::(\d{2}))?/i;

  // yyyy-mm-dd (ISO, always Gregorian)
  const isoMatch = text.match(
    /(?<!\d)((?:19|20)\d{2})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?(?![\d])/,
  );
  if (isoMatch) {
    const iso = bangkokIso(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
      Number(isoMatch[4] ?? 0),
      Number(isoMatch[5] ?? 0),
      Number(isoMatch[6] ?? 0),
    );
    if (iso) return { iso, text: isoMatch[0] };
  }

  // dd/mm/yyyy HH:mm — scanned candidate by candidate so that account numbers
  // such as 123-4-56789-0 can never be mistaken for a date.
  const numericPattern =
    /(?<![\d/.-])(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?![\d/.-])(?:\s*[,|]?\s*(?:เวลา|time)?\s*(\d{1,2})[:.](\d{2})(?::(\d{2}))?)?/gi;
  for (const numeric of text.matchAll(numericPattern)) {
    const year = normalizeYear(Number(numeric[3]));
    if (!plausibleYear(year)) continue;
    const iso = bangkokIso(
      year,
      Number(numeric[2]),
      Number(numeric[1]),
      Number(numeric[4] ?? 0),
      Number(numeric[5] ?? 0),
      Number(numeric[6] ?? 0),
    );
    if (iso) return { iso, text: numeric[0] };
  }

  // 01 ธ.ค. 2569 14:32
  const thaiMonth = text.match(/(\d{1,2})\s*([\u0E00-\u0E7F.]+)\s*(\d{2,4})(?!\d)/);
  if (thaiMonth) {
    const month = THAI_MONTHS[thaiMonth[2]!.trim()];
    const year = normalizeYear(Number(thaiMonth[3]));
    if (month && plausibleYear(year)) {
      const timeMatch = text.slice(thaiMonth.index ?? 0).match(timePattern);
      const iso = bangkokIso(
        year,
        month,
        Number(thaiMonth[1]),
        Number(timeMatch?.[1] ?? 0),
        Number(timeMatch?.[2] ?? 0),
        Number(timeMatch?.[3] ?? 0),
      );
      if (iso) return { iso, text: thaiMonth[0] };
    }
  }

  // 01 Dec 2026 14:32
  const enMonth = text.match(/(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+((?:19|20)\d{2})(?!\d)/);
  if (enMonth) {
    const month = EN_MONTHS[enMonth[2]!.slice(0, 3).toLowerCase()];
    const year = Number(enMonth[3]);
    if (month && plausibleYear(year)) {
      const timeMatch = text.slice(enMonth.index ?? 0).match(timePattern);
      const iso = bangkokIso(
        year,
        month,
        Number(enMonth[1]),
        Number(timeMatch?.[1] ?? 0),
        Number(timeMatch?.[2] ?? 0),
        Number(timeMatch?.[3] ?? 0),
      );
      if (iso) return { iso, text: enMonth[0] };
    }
  }

  return {};
}

function parseAmountFromMatch(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const clean = raw.replace(/,/g, '').replace(/\s/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return undefined;
  const value = Number(clean);
  if (!Number.isFinite(value) || value <= 0 || value > 1_000_000_000) return undefined;
  return Math.round(value * 100) / 100;
}

export function parseAmount(text: string): { amount?: number; text?: string; inferred?: boolean } {
  const patterns = [
    /(?:จำนวนเงิน|ยอดเงิน|ยอดโอน|ยอดชำระ|amount|total)\s*[:：]?\s*(?:thb|฿)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:บาท|thb|฿)?/i,
    /(?:thb|฿)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /([\d,]+\.\d{2})\s*(?:บาท|thb|฿)/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    const amount = parseAmountFromMatch(match?.[1]);
    if (amount !== undefined) return { amount, text: match?.[0] };
  }

  // Fallback for OCR that splits a label from its value across lines:
  // pick the largest 2-decimal number that is not part of a date or a time.
  const candidates = [...text.matchAll(/(?<![\d/:.-])(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?![\d/])/g)]
    .map((m) => parseAmountFromMatch(`${m[1]}.${m[2]}`))
    .filter((v): v is number => v !== undefined);

  if (candidates.length > 0) {
    return { amount: Math.max(...candidates), inferred: true };
  }

  return {};
}

function cleanValue(value: string): string {
  return value
    .replace(/^[\s:：\-|]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function firstLineValue(lines: string[], labels: RegExp): string | undefined {
  for (const line of lines) {
    const match = line.match(labels);
    if (match) {
      const value = cleanValue(line.replace(labels, '')).slice(0, 80);
      if (value.length >= 2) return value;
    }
  }
  return undefined;
}

export function parseReference(text: string): {
  reference?: string;
  providerTransactionId?: string;
} {
  const normalized = normalizeText(text).toUpperCase();
  const candidates: string[] = [];

  const labelled =
    /(?:รหัสอ้างอิง|เลขที่อ้างอิง|หมายเลขอ้างอิง|เลขที่รายการ|รหัสธุรกรรม|เลขที่ธุรกรรม|อ้างอิง|REFERENCE(?:\s*(?:NO|ID|NUMBER))?|TRANSACTION\s*(?:ID|NO)|REF\s*(?:NO|ID)?)\s*[:：]?\s*([A-Z0-9][A-Z0-9\-]{5,40})/g;
  let match: RegExpExecArray | null;
  while ((match = labelled.exec(normalized))) {
    candidates.push(match[1]!.replace(/-+$/, ''));
  }

  // Long alphanumeric tokens that are not dates/amounts/phone numbers.
  for (const token of normalized.match(/[A-Z0-9]{12,40}/g) ?? []) {
    if (/^\d{4}-\d{2}-\d{2}/.test(token)) continue;
    if (/^\d{10}$/.test(token)) continue; // phone / account
    if (/^\d+$/.test(token) && token.length < 14) continue;
    candidates.push(token);
  }

  const unique = [...new Set(candidates)].filter((c) => c.length >= 6);
  const transactionId = unique.find((c) => /^[A-Z0-9]{10,}$/.test(c) && /\d/.test(c));

  return {
    reference: unique[0],
    providerTransactionId: transactionId ?? unique[0],
  };
}

export function parseAccounts(text: string): {
  senderAccount?: string;
  receiverAccount?: string;
} {
  const lines = normalizeText(text).split('\n');
  const accountPattern =
    /(x{3,}[\dxX\-\s]{2,}|\d{3}[- ]?\d{1,2}[- ]?\d{5,6}[- ]?\d{1,2}|\d{10,15})/;

  const senderLabels = /(?:จาก|ผู้โอน|ต้นทาง|sender|from)/i;
  const receiverLabels = /(?:ไปยัง|ผู้รับ|ปลายทาง|receiver|to\b|beneficiary)/i;

  const senderAccounts: string[] = [];
  const receiverAccounts: string[] = [];
  const unassigned: string[] = [];

  // Labels often sit on their own line and the account number on the next one,
  // so carry the last seen role forward.
  let context: 'sender' | 'receiver' | null = null;

  for (const line of lines) {
    const account = line.match(accountPattern)?.[1];
    const accountValue = account ? account.replace(/\s{2,}/g, ' ').trim() : undefined;

    if (!accountValue) {
      if (senderLabels.test(line)) context = 'sender';
      else if (receiverLabels.test(line)) context = 'receiver';
      continue;
    }

    const role = senderLabels.test(line)
      ? 'sender'
      : receiverLabels.test(line)
        ? 'receiver'
        : context;

    if (role === 'sender') senderAccounts.push(accountValue);
    else if (role === 'receiver') receiverAccounts.push(accountValue);
    else unassigned.push(accountValue);
  }

  // With exactly one unresolved account it is almost always the payee.
  if (receiverAccounts.length === 0 && unassigned.length === 1 && senderAccounts.length > 0) {
    receiverAccounts.push(unassigned[0]!);
  }

  return {
    senderAccount: senderAccounts[0],
    receiverAccount:
      receiverAccounts[0] ?? (senderAccounts.length > 1 ? senderAccounts[1] : undefined),
  };
}

function looksLikeName(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = value
    .replace(/\s+/g, ' ')
    .replace(/(?:บัญชี|account|เลขที่|no\.?|วันที่|date|เวลา|time|จำนวน|amount).*$/i, '')
    .trim();
  if (cleaned.length < 2 || cleaned.length > 80) return undefined;
  if (/^[\d.,\s\-/]+$/.test(cleaned)) return undefined;
  return cleaned;
}

export function parseSlipText(rawText: string): ParsedSlip {
  const text = normalizeText(rawText);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const bank = detectBank(text);
  const amount = parseAmount(text);
  const date = parseDate(text);
  const refs = parseReference(text);
  const accounts = parseAccounts(text);

  let senderName = firstLineValue(lines, /^\s*(?:จาก|ผู้โอน|sender|from)\s*[:：]?\s*/i);
  let receiverName = firstLineValue(
    lines,
    /^\s*(?:ไปยัง|ผู้รับ|receiver|beneficiary|to)\s*[:：]?\s*/i,
  );

  if (!senderName) {
    const honorific = text.match(/((?:นาย|นางสาว|นาง|Mr\.|Mrs\.|Ms\.)\s*[\u0E00-\u0E7FA-Za-z][^\n]{1,50})/);
    if (honorific) {
      // The first honorific name on a Thai slip is normally the payer.
      senderName = honorific[1];
    }
  }

  senderName = looksLikeName(senderName);
  receiverName = looksLikeName(receiverName);

  const warnings: string[] = [];
  if (!amount.amount) warnings.push('ไม่พบจำนวนเงินในภาพ (amount not detected)');
  else if (amount.inferred) {
    warnings.push('จำนวนเงินถูกอนุมานจากตัวเลขในภาพ (ไม่พบป้ายกำกับ) โปรดตรวจสอบก่อนใช้');
  }
  if (!date.iso) warnings.push('ไม่พบวันเวลาทำรายการ (transaction date/time not detected)');
  if (!refs.reference) warnings.push('ไม่พบเลขอ้างอิง (transaction reference not detected)');
  if (!accounts.receiverAccount) warnings.push('ไม่พบบัญชีผู้รับ (receiver account not detected)');
  if (!bank) warnings.push('ไม่พบชื่อธนาคาร (bank not detected)');

  return {
    bankCode: bank?.code,
    bankName: bank?.name,
    senderName: senderName ?? undefined,
    senderAccount: accounts.senderAccount,
    receiverName: receiverName ?? undefined,
    receiverAccount: accounts.receiverAccount,
    amount: amount.amount,
    currency: 'THB',
    transferAt: date.iso,
    dateText: date.text,
    reference: refs.reference,
    providerTransactionId: refs.providerTransactionId,
    warnings,
    rawLines: lines,
  };
}

import Papa from 'papaparse';

export interface TableParseResult {
  rows: unknown[][];
  format: 'csv' | 'xlsx';
  warnings: string[];
}

function decodeText(buffer: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '');
  } catch {
    // Thai bank exports often use TIS-620 / windows-874.
    return new TextDecoder('windows-874').decode(buffer).replace(/^\uFEFF/, '');
  }
}

export function parseCsv(buffer: Buffer): TableParseResult {
  const text = decodeText(buffer);
  const warnings: string[] = [];

  const candidates = [',', ';', '\t', '|'];
  let best: { delimiter: string; rows: unknown[][] } | null = null;
  for (const delimiter of candidates) {
    const parsed = Papa.parse<string[]>(text, {
      delimiter,
      header: false,
      skipEmptyLines: 'greedy',
    });
    const rows = (parsed.data ?? []).map((row) => row.map((cell) => String(cell ?? '').trim()));
    const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
    if (!best || width > best.rows.reduce((m, r) => Math.max(m, r.length), 0)) {
      best = { delimiter, rows };
    }
  }

  if (!best || best.rows.length === 0) warnings.push('ไฟล์ CSV ว่างเปล่า');
  return { rows: best?.rows ?? [], format: 'csv', warnings };
}

function cellValue(value: unknown): unknown {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    const v = value as Record<string, unknown>;
    if (Array.isArray(v.richText)) {
      return (v.richText as Array<{ text?: string }>).map((r) => r.text ?? '').join('');
    }
    if (typeof v.text === 'string') return v.text;
    if (typeof v.result === 'number' || typeof v.result === 'string') return v.result;
    if (typeof v.hyperlink === 'string') return v.hyperlink;
    return String(value);
  }
  return value;
}

export async function parseXlsx(buffer: Buffer): Promise<TableParseResult> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

  const sheet = workbook.worksheets[0];
  if (!sheet) return { rows: [], format: 'xlsx', warnings: ['ไม่พบชีตในไฟล์ Excel'] };

  const rows: unknown[][] = [];
  const warnings: string[] = [];
  if (workbook.worksheets.length > 1) {
    warnings.push(`ไฟล์มี ${workbook.worksheets.length} ชีต อ่านเฉพาะชีตแรก (${sheet.name})`);
  }

  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values: unknown[] = [];
    row.eachCell({ includeEmpty: true }, (cell) => {
      values.push(cellValue(cell.value));
    });
    rows.push(values);
  });

  return { rows, format: 'xlsx', warnings };
}

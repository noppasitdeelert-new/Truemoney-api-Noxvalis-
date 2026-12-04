import ExcelJS from 'exceljs';

export interface ExportEntry {
  occurredAt: Date | null;
  dateText: string | null;
  timeText: string | null;
  description: string | null;
  amountIn: unknown;
  amountOut: unknown;
  balance: unknown;
  direction: string | null;
  isPossibleDuplicate: boolean;
}

const HEADERS = [
  'Date',
  'Time',
  'Description',
  'Amount In',
  'Amount Out',
  'Balance',
  'Direction',
  'Possible Duplicate',
];

function money(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function bangkokDate(date: Date | null): string {
  if (!date) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function bangkokTime(date: Date | null): string {
  if (!date) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

function csvCell(value: string | number | null): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function entriesToCsv(entries: ExportEntry[], meta: { statementId?: string } = {}): string {
  const lines: string[] = [];
  lines.push(
    [
      'Statement ID',
      meta.statementId ?? '',
      '',
      '',
      '',
      '',
      '',
      '',
    ]
      .map(csvCell)
      .join(','),
  );
  lines.push(HEADERS.map(csvCell).join(','));

  let totalIn = 0;
  let totalOut = 0;
  for (const entry of entries) {
    const amountIn = money(entry.amountIn);
    const amountOut = money(entry.amountOut);
    totalIn += amountIn ?? 0;
    totalOut += amountOut ?? 0;
    lines.push(
      [
        entry.occurredAt ? bangkokDate(entry.occurredAt) : (entry.dateText ?? ''),
        entry.occurredAt ? bangkokTime(entry.occurredAt) : (entry.timeText ?? ''),
        entry.description ?? '',
        amountIn,
        amountOut,
        money(entry.balance),
        entry.direction ?? '',
        entry.isPossibleDuplicate ? 'YES' : 'NO',
      ]
        .map(csvCell)
        .join(','),
    );
  }

  lines.push('');
  lines.push(['', '', 'TOTAL', totalIn.toFixed(2), totalOut.toFixed(2), '', '', ''].join(','));
  // UTF-8 BOM so Excel opens Thai text correctly.
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export async function entriesToXlsx(
  entries: ExportEntry[],
  meta: { statementId?: string; filename?: string },
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'VEXIS Slip Verification Engine';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Statement', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Time', key: 'time', width: 10 },
    { header: 'Description', key: 'description', width: 50 },
    { header: 'Amount In', key: 'amountIn', width: 16 },
    { header: 'Amount Out', key: 'amountOut', width: 16 },
    { header: 'Balance', key: 'balance', width: 16 },
    { header: 'Direction', key: 'direction', width: 12 },
    { header: 'Possible Duplicate', key: 'duplicate', width: 20 },
  ];

  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1B1B3A' },
  };

  let totalIn = 0;
  let totalOut = 0;
  for (const entry of entries) {
    const amountIn = money(entry.amountIn);
    const amountOut = money(entry.amountOut);
    totalIn += amountIn ?? 0;
    totalOut += amountOut ?? 0;
    sheet.addRow({
      date: entry.occurredAt ? bangkokDate(entry.occurredAt) : (entry.dateText ?? ''),
      time: entry.occurredAt ? bangkokTime(entry.occurredAt) : (entry.timeText ?? ''),
      description: entry.description ?? '',
      amountIn,
      amountOut,
      balance: money(entry.balance),
      direction: entry.direction ?? '',
      duplicate: entry.isPossibleDuplicate ? 'YES' : 'NO',
    });
  }

  const totalRow = sheet.addRow({
    description: 'TOTAL',
    amountIn: totalIn,
    amountOut: totalOut,
  });
  totalRow.font = { bold: true };

  sheet.getColumn('amountIn').numFmt = '#,##0.00';
  sheet.getColumn('amountOut').numFmt = '#,##0.00';
  sheet.getColumn('balance').numFmt = '#,##0.00';

  const metaSheet = workbook.addWorksheet('Info');
  metaSheet.columns = [
    { header: 'Field', key: 'field', width: 26 },
    { header: 'Value', key: 'value', width: 60 },
  ];
  metaSheet.addRows([
    { field: 'Statement ID', value: meta.statementId ?? '' },
    { field: 'Source file', value: meta.filename ?? '' },
    { field: 'Exported at', value: new Date().toISOString() },
    { field: 'Entries', value: entries.length },
    {
      field: 'Disclaimer',
      value:
        'ข้อมูลนี้อ่านจากไฟล์ที่ผู้ใช้นำเข้า ระบบไม่สามารถรับรองความถูกต้องของเอกสารต้นฉบับได้',
    },
  ]);

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

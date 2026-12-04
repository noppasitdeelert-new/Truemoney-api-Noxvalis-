import type { SlipStatus } from './types';

const THAI_DATE = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
});

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return THAI_DATE.format(date);
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('th-TH', {
    dateStyle: 'medium',
    timeZone: 'Asia/Bangkok',
  }).format(date);
}

export function formatMoney(
  value: string | number | null | undefined,
  currency = 'THB',
): string {
  if (value === null || value === undefined || value === '') return '—';
  const number = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(number)) return '—';
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(number) + (currency ? ` ${currency}` : '');
}

export function formatNumber(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const number = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(number)) return '—';
  return new Intl.NumberFormat('th-TH').format(number);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function formatRelative(value: string | null | undefined): string {
  if (!value) return 'ไม่มีข้อมูล';
  const date = new Date(value).getTime();
  if (Number.isNaN(date)) return '—';
  const diff = Date.now() - date;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'เมื่อสักครู่';
  if (minutes < 60) return `${minutes} นาทีที่แล้ว`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ชั่วโมงที่แล้ว`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} วันที่แล้ว`;
  return formatDate(new Date(date));
}

export const STATUS_META: Record<
  SlipStatus,
  { label: string; className: string; dot: string }
> = {
  VERIFIED: {
    label: 'VERIFIED',
    className: 'bg-mint/10 text-mint border-mint/30',
    dot: 'bg-mint',
  },
  DUPLICATE: {
    label: 'DUPLICATE',
    className: 'bg-amber/10 text-amber border-amber/30',
    dot: 'bg-amber',
  },
  WRONG_ACCOUNT: {
    label: 'WRONG_ACCOUNT',
    className: 'bg-orange-500/10 text-orange-300 border-orange-500/30',
    dot: 'bg-orange-400',
  },
  PENDING: {
    label: 'PENDING',
    className: 'bg-cyan/10 text-cyan border-cyan/30',
    dot: 'bg-cyan',
  },
  REJECTED: {
    label: 'REJECTED',
    className: 'bg-rose/10 text-rose border-rose/30',
    dot: 'bg-rose',
  },
  OCR_FAILED: {
    label: 'OCR_FAILED',
    className: 'bg-rose/10 text-rose border-rose/30',
    dot: 'bg-rose',
  },
  UNVERIFIED: {
    label: 'UNVERIFIED',
    className: 'bg-white/5 text-muted border-line',
    dot: 'bg-faint',
  },
};

export const STATEMENT_STATUS_LABEL: Record<string, string> = {
  PARSED: 'อ่านสำเร็จ',
  PARTIAL: 'อ่านได้บางส่วน',
  FAILED: 'อ่านไม่สำเร็จ',
  PENDING: 'รอดำเนินการ',
};

export function statusLabel(status: SlipStatus): string {
  return STATUS_META[status]?.label ?? status;
}

export function shorten(value: string, length = 14): string {
  if (value.length <= length) return value;
  return `${value.slice(0, length)}…`;
}

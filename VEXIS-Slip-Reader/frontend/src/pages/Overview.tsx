import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CopyX,
  FileSpreadsheet,
  KeyRound,
  ScanLine,
  ShieldCheck,
  ShieldQuestion,
  Clock3,
} from 'lucide-react';
import { apiGet, ApiError } from '../lib/api';
import type { DashboardCharts, DashboardSummary } from '../lib/types';
import { Badge, Card, ErrorState, PageHeader, Spinner } from '../components/ui';
import { STATUS_META, formatDateTime, formatMoney, formatNumber } from '../lib/format';

const tooltipStyle = {
  backgroundColor: '#0e1226',
  border: '1px solid #1c2444',
  borderRadius: 12,
  fontSize: 12,
  color: '#eaefff',
};

export default function OverviewPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [charts, setCharts] = useState<DashboardCharts | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [summaryRes, chartsRes] = await Promise.all([
        apiGet<DashboardSummary>('/dashboard/summary'),
        apiGet<DashboardCharts>('/dashboard/charts'),
      ]);
      setSummary(summaryRes.data);
      setCharts(chartsRes.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'โหลดข้อมูลภาพรวมไม่สำเร็จ');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!summary || !charts) return <Spinner label="กำลังโหลดภาพรวมระบบ…" />;

  const daily = charts.daily.map((point) => ({
    ...point,
    label: point.day.slice(5),
  }));

  const cards = [
    {
      label: 'สลิปทั้งหมด',
      value: formatNumber(summary.slips.total),
      note: `24 ชม. ล่าสุด +${summary.slips.last24h}`,
      icon: ScanLine,
      accent: 'text-violet-soft',
      ring: 'border-violet/25 bg-violet/5',
    },
    {
      label: 'VERIFIED',
      value: formatNumber(summary.slips.byStatus.VERIFIED ?? 0),
      note: 'ยืนยันจากผู้ให้บริการแล้ว',
      icon: ShieldCheck,
      accent: 'text-mint',
      ring: 'border-mint/25 bg-mint/5',
    },
    {
      label: 'DUPLICATE',
      value: formatNumber(summary.slips.byStatus.DUPLICATE ?? 0),
      note: 'ธุรกรรมถูกใช้ซ้ำ',
      icon: CopyX,
      accent: 'text-amber',
      ring: 'border-amber/25 bg-amber/5',
    },
    {
      label: 'PENDING',
      value: formatNumber(summary.slips.byStatus.PENDING ?? 0),
      note: 'รอผลจากผู้ให้บริการ',
      icon: Clock3,
      accent: 'text-cyan',
      ring: 'border-cyan/25 bg-cyan/5',
    },
    {
      label: 'REJECTED',
      value: formatNumber(
        (summary.slips.byStatus.REJECTED ?? 0) + (summary.slips.byStatus.OCR_FAILED ?? 0),
      ),
      note: 'รวม OCR_FAILED',
      icon: ShieldQuestion,
      accent: 'text-rose',
      ring: 'border-rose/25 bg-rose/5',
    },
    {
      label: 'Statement',
      value: formatNumber(summary.statements.count),
      note: `${formatNumber(summary.statements.entries)} รายการ`,
      icon: FileSpreadsheet,
      accent: 'text-cyan',
      ring: 'border-cyan/25 bg-cyan/5',
    },
    {
      label: 'เงินเข้า (Statement)',
      value: formatMoney(summary.statements.totalIn),
      note: 'จากไฟล์ที่นำเข้า',
      icon: ArrowDownLeft,
      accent: 'text-mint',
      ring: 'border-mint/25 bg-mint/5',
    },
    {
      label: 'เงินออก (Statement)',
      value: formatMoney(summary.statements.totalOut),
      note: 'จากไฟล์ที่นำเข้า',
      icon: ArrowUpRight,
      accent: 'text-rose',
      ring: 'border-rose/25 bg-rose/5',
    },
    {
      label: 'API Requests 24 ชม.',
      value: formatNumber(summary.api.requests24h),
      note: `${summary.api.activeTokens} token ที่ใช้งาน`,
      icon: KeyRound,
      accent: 'text-violet-soft',
      ring: 'border-violet/25 bg-violet/5',
    },
  ];

  return (
    <div>
      <PageHeader
        title="Overview"
        eyebrow="Control Center"
        subtitle="ภาพรวมการอ่านสลิป ผลตรวจสอบ และรายการเดินบัญชีจาก Statement ที่นำเข้า"
        actions={
          <div className="flex items-center gap-2 text-[11px] text-muted">
            <span className="flex items-center gap-1.5 rounded-full border border-line bg-panel2 px-3 py-1.5 font-mono">
              <span
                className={`h-1.5 w-1.5 rounded-full ${summary.provider.configured ? 'bg-mint' : 'bg-amber'}`}
              />
              provider: {summary.provider.name}
            </span>
            <Badge className="border-line bg-panel2 text-muted">
              mode: {summary.verificationMode}
            </Badge>
          </div>
        }
      />

      {!summary.provider.configured ? (
        <div className="mb-5 rounded-xl border border-amber/25 bg-amber/5 px-4 py-3 text-xs leading-relaxed text-amber">
          <span className="font-semibold">ยังไม่ได้เชื่อมต่อผู้ให้บริการตรวจสอบ</span> — ระบบจะไม่คืน
          สถานะ VERIFIED จาก OCR เด็ดขาด สลิปจะถูกบันทึกเป็น PENDING หรือ UNVERIFIED
          จนกว่าจะตั้งค่า Provider (ดู README หัวข้อ Provider Adapter)
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[11px] uppercase tracking-wider text-muted">
                    {card.label}
                  </p>
                  <p className="mt-1.5 truncate font-mono text-xl font-semibold text-ink sm:text-2xl">
                    {card.value}
                  </p>
                  <p className="mt-1 truncate text-[10px] text-faint">{card.note}</p>
                </div>
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${card.ring}`}>
                  <Icon className={`h-4 w-4 ${card.accent}`} />
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">ธุรกรรมรายวัน (30 วัน)</h2>
            <span className="font-mono text-[10px] text-faint">slips / day</span>
          </div>
          <div className="h-64 w-full">
            {daily.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-faint">
                ยังไม่มีข้อมูลธุรกรรม
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={daily} margin={{ top: 5, right: 6, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="verifiedGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#34d399" stopOpacity={0.5} />
                      <stop offset="100%" stopColor="#34d399" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="totalGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#7c5cff" stopOpacity={0.45} />
                      <stop offset="100%" stopColor="#7c5cff" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1c2444" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#5e6789', fontSize: 10 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fill: '#5e6789', fontSize: 10 }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 11, color: '#8e97bd' }} />
                  <Area
                    type="monotone"
                    dataKey="total"
                    name="ทั้งหมด"
                    stroke="#7c5cff"
                    strokeWidth={2}
                    fill="url(#totalGradient)"
                  />
                  <Area
                    type="monotone"
                    dataKey="verified"
                    name="VERIFIED"
                    stroke="#34d399"
                    strokeWidth={2}
                    fill="url(#verifiedGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="mb-4 text-sm font-semibold text-ink">สถานะสลิป</h2>
          <div className="space-y-2.5">
            {Object.entries(STATUS_META).map(([status, meta]) => {
              const count = summary.slips.byStatus[status as keyof typeof summary.slips.byStatus] ?? 0;
              const total = summary.slips.total || 1;
              const width = Math.min(Math.round((count / total) * 100), 100);
              return (
                <div key={status}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 font-mono text-muted">
                      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                      {meta.label}
                    </span>
                    <span className="font-mono text-ink">{formatNumber(count)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                    <div
                      className={`h-full rounded-full ${meta.dot}`}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">รายรับ–รายจ่ายจาก Statement</h2>
            <span className="font-mono text-[10px] text-faint">statement flow</span>
          </div>
          <div className="h-56 w-full">
            {charts.statementFlow.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-faint">
                ยังไม่มี Statement ที่นำเข้า
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.statementFlow} margin={{ top: 5, right: 6, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1c2444" vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: '#5e6789', fontSize: 10 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fill: '#5e6789', fontSize: 10 }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value: number) => formatMoney(value)} />
                  <Legend wrapperStyle={{ fontSize: 11, color: '#8e97bd' }} />
                  <Bar dataKey="in" name="เงินเข้า" fill="#34d399" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="out" name="เงินออก" fill="#fb7185" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-sm font-semibold text-ink">สลิปล่าสุด</h2>
            <Link to="/verification" className="text-[11px] text-violet-soft hover:underline">
              ดูทั้งหมด
            </Link>
          </div>
          {charts.latestSlips.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-faint">ยังไม่มีสลิป</div>
          ) : (
            <ul className="divide-y divide-line-soft">
              {charts.latestSlips.map((slip) => {
                const meta = STATUS_META[slip.status];
                return (
                  <li key={slip.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-ink">
                        {slip.bankName ?? 'ไม่ทราบธนาคาร'}
                      </p>
                      <p className="truncate font-mono text-[10px] text-faint">
                        {slip.reference ?? slip.id.slice(0, 8)} · {formatDateTime(slip.createdAt)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-xs text-ink">{formatMoney(slip.amount, slip.currency)}</p>
                      <span className={`mt-1 inline-block rounded-full border px-1.5 py-0.5 font-mono text-[9px] ${meta.className}`}>
                        {meta.label}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

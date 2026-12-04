import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import {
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
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Search,
  UploadCloud,
  Wallet,
} from 'lucide-react';
import { apiGet, apiGetList, apiUpload, downloadFile, ApiError } from '../lib/api';
import type {
  Statement,
  StatementEntry,
  StatementGroup,
  StatementReadResponse,
} from '../lib/types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Notice,
  PageHeader,
  Select,
  Spinner,
} from '../components/ui';
import {
  STATEMENT_STATUS_LABEL,
  formatBytes,
  formatDateTime,
  formatMoney,
} from '../lib/format';
import { useToast } from '../context/ToastContext';

const ACCEPTED = [
  'application/pdf',
  'text/csv',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
];
const MAX_MB = 20;

interface StatementDetail {
  data: StatementEntry[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  statement: Statement;
  groups: { daily: StatementGroup[]; monthly: StatementGroup[] };
  duplicateCount: number;
  disclaimer: string;
}

const tooltipStyle = {
  backgroundColor: '#0e1226',
  border: '1px solid #1c2444',
  borderRadius: 12,
  fontSize: 12,
  color: '#eaefff',
};

export default function StatementReaderPage() {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<StatementReadResponse | null>(null);
  const [transientErrors, setTransientErrors] = useState<Array<{ rowIndex: number; reason: string }>>([]);

  const [detail, setDetail] = useState<StatementDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [history, setHistory] = useState<Statement[]>([]);

  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [direction, setDirection] = useState('');
  const [duplicatesOnly, setDuplicatesOnly] = useState(false);
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [page, setPage] = useState(1);

  const loadHistory = useCallback(async () => {
    try {
      const response = await apiGetList<Statement>('/statements/history', {
        pageSize: 8,
      });
      setHistory(response.data);
    } catch {
      /* history is non-critical */
    }
  }, []);

  const loadDetail = useCallback(
    async (statementId: string, targetPage = 1) => {
      setLoadingDetail(true);
      try {
        const response = (await apiGet<StatementEntry[]>(`/statements/${statementId}`, {
          page: targetPage,
          pageSize: 25,
          q: query || undefined,
          from: from || undefined,
          to: to || undefined,
          direction: direction || undefined,
          duplicatesOnly: duplicatesOnly ? 'true' : undefined,
          minAmount: minAmount || undefined,
          maxAmount: maxAmount || undefined,
        })) as unknown as StatementDetail;
        setDetail(response);
        setPage(targetPage);
      } catch (err) {
        toast.error('โหลด Statement ไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
      } finally {
        setLoadingDetail(false);
      }
    },
    [query, from, to, direction, duplicatesOnly, minAmount, maxAmount, toast],
  );

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  function pickFile(candidate: File | undefined) {
    if (!candidate) return;
    const allowed = ACCEPTED.includes(candidate.type) || /\.(csv|xlsx|pdf)$/i.test(candidate.name);
    if (!allowed) {
      toast.error('ไฟล์ไม่รองรับ', 'รองรับเฉพาะ PDF, CSV และ XLSX');
      return;
    }
    if (candidate.size > MAX_MB * 1024 * 1024) {
      toast.error('ไฟล์ใหญ่เกินกำหนด', `ไม่เกิน ${MAX_MB} MB`);
      return;
    }
    setFile(candidate);
  }

  async function upload() {
    if (!file) return;
    setUploading(true);
    setUploadResult(null);
    setDetail(null);
    setTransientErrors([]);
    try {
      const response = await apiUpload<StatementReadResponse>('/statements/read', file);
      setUploadResult(response.data);
      setTransientErrors(response.data.errors);
      toast.success(
        'อ่าน Statement สำเร็จ',
        `${response.data.summary.entryCount} รายการ · เงินเข้า ${formatMoney(response.data.summary.totalIn)}`,
      );
      await loadDetail(response.data.statement.id);
      await loadHistory();
      setFile(null);
    } catch (err) {
      toast.error('อ่าน Statement ไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    } finally {
      setUploading(false);
    }
  }

  const statement = detail?.statement ?? uploadResult?.statement ?? null;
  const warnings = useMemo(() => {
    const fromMeta = detail?.statement.metadata?.warnings ?? uploadResult?.warnings ?? [];
    return [...new Set(fromMeta)];
  }, [detail, uploadResult]);

  async function exportAs(format: 'csv' | 'xlsx') {
    if (!statement) return;
    try {
      await downloadFile(
        `/statements/${statement.id}/export?format=${format}`,
        `vexis-statement-${statement.id.slice(0, 8)}.${format}`,
      );
      toast.success(`ดาวน์โหลด ${format.toUpperCase()} แล้ว`);
    } catch (err) {
      toast.error('ดาวน์โหลดไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    }
  }

  const chartData = (detail?.groups.daily ?? []).slice(-14).map((group) => ({
    ...group,
    label: (group.date ?? '').slice(5),
  }));

  return (
    <div>
      <PageHeader
        title="Statement Reader"
        eyebrow="PDF · CSV · XLSX"
        subtitle="อัปโหลดรายการเดินบัญชี ระบบจะแยกวันที่ เวลา รายละเอียด เงินเข้า เงินออก และยอดคงเหลือ พร้อมสรุปและส่งออก"
        actions={
          statement ? (
            <>
              <Button variant="secondary" onClick={() => exportAs('csv')} icon={<Download className="h-4 w-4" />}>
                CSV
              </Button>
              <Button variant="secondary" onClick={() => exportAs('xlsx')} icon={<FileSpreadsheet className="h-4 w-4" />}>
                Excel
              </Button>
            </>
          ) : null
        }
      />

      <div className="mb-4">
        <Notice tone="warning" title="Statement เป็นข้อมูลที่ผู้ใช้นำเข้า">
          ระบบอ่านตามรูปแบบไฟล์และตัวเลขที่ตรวจพบเท่านั้น ไม่สามารถรับรองความถูกต้องของเอกสารต้นฉบับหรือ
          ยอดเงินจริงได้ ผู้ดูแลต้องตรวจสอบกับธนาคารต้นทางอีกครั้ง
        </Notice>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <Card className="p-4 sm:p-5">
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event: DragEvent<HTMLDivElement>) => {
              event.preventDefault();
              setDragging(false);
              pickFile(event.dataTransfer.files?.[0]);
            }}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click();
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
              dragging ? 'border-violet bg-violet/10' : 'border-line bg-panel2/50 hover:border-violet/50'
            }`}
          >
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan/30 bg-cyan/10 text-cyan">
              <UploadCloud className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-ink">ลากไฟล์ Statement มาวาง</p>
            <p className="mt-1 text-xs text-muted">PDF, CSV, XLSX · ไม่เกิน {MAX_MB} MB</p>
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.csv,.xlsx,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(event) => pickFile(event.target.files?.[0])}
            />
          </div>

          {file ? (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-line bg-panel2/60 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-cyan" />
                <div className="min-w-0">
                  <p className="truncate text-xs text-ink">{file.name}</p>
                  <p className="font-mono text-[10px] text-faint">{formatBytes(file.size)}</p>
                </div>
              </div>
              <Button onClick={upload} loading={uploading} className="px-3 py-1.5 text-xs">
                อ่านไฟล์
              </Button>
            </div>
          ) : null}

          {uploading ? (
            <p className="mt-3 text-center font-mono text-[10px] text-faint vx-pulse">
              กำลังแยกข้อมูลจากไฟล์…
            </p>
          ) : null}

          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                ประวัติการนำเข้า
              </h2>
              <button
                type="button"
                onClick={loadHistory}
                className="text-[10px] text-violet-soft hover:underline"
              >
                รีเฟรช
              </button>
            </div>
            {history.length === 0 ? (
              <p className="rounded-lg border border-line bg-panel2/40 px-3 py-4 text-center text-[11px] text-faint">
                ยังไม่มี Statement ที่นำเข้า
              </p>
            ) : (
              <ul className="space-y-1.5">
                {history.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => loadDetail(item.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition ${
                        statement?.id === item.id
                          ? 'border-violet/50 bg-violet/10'
                          : 'border-line bg-panel2/40 hover:border-violet/30'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[11px] text-ink">{item.originalName}</p>
                        <p className="font-mono text-[10px] text-faint">
                          {item.sourceFormat.toUpperCase()} · {item.entryCount} รายการ ·{' '}
                          {formatDateTime(item.createdAt)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9px] ${
                          item.status === 'PARSED'
                            ? 'border-mint/30 bg-mint/10 text-mint'
                            : item.status === 'PARTIAL'
                              ? 'border-amber/30 bg-amber/10 text-amber'
                              : 'border-rose/30 bg-rose/10 text-rose'
                        }`}
                      >
                        {STATEMENT_STATUS_LABEL[item.status] ?? item.status}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          {!statement ? (
            <EmptyState
              icon={<Wallet className="h-5 w-5" />}
              title="ยังไม่มี Statement ที่เลือก"
              description="อัปโหลดไฟล์ใหม่หรือเลือกจากประวัติ เพื่อดูสรุปและรายการเดินบัญชี"
            />
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{statement.originalName}</p>
                  <p className="font-mono text-[10px] text-faint">
                    {statement.sourceFormat.toUpperCase()} · {formatBytes(statement.size)} ·{' '}
                    {formatDateTime(statement.createdAt)}
                  </p>
                </div>
                <Badge className="border-line bg-panel2 text-muted">
                  {STATEMENT_STATUS_LABEL[statement.status] ?? statement.status}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  {
                    label: 'เงินเข้ารวม',
                    value: formatMoney(statement.totalIn),
                    icon: ArrowDownLeft,
                    tone: 'text-mint',
                  },
                  {
                    label: 'เงินออกอรวม',
                    value: formatMoney(statement.totalOut),
                    icon: ArrowUpRight,
                    tone: 'text-rose',
                  },
                  {
                    label: 'จำนวนรายการ',
                    value: String(statement.entryCount),
                    icon: FileSpreadsheet,
                    tone: 'text-cyan',
                  },
                  {
                    label: 'ยอดคงเหลือล่าสุด',
                    value: formatMoney(statement.closingBalance),
                    icon: Wallet,
                    tone: 'text-violet-soft',
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="rounded-xl border border-line bg-panel2/50 p-3">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] uppercase tracking-wider text-faint">{item.label}</p>
                        <Icon className={`h-3.5 w-3.5 ${item.tone}`} />
                      </div>
                      <p className="mt-1 font-mono text-sm text-ink">{item.value}</p>
                    </div>
                  );
                })}
              </div>

              {statement.openingBalance !== null ? (
                <p className="text-[11px] text-muted">
                  ยอดยกมา: <span className="font-mono text-ink">{formatMoney(statement.openingBalance)}</span>
                </p>
              ) : null}

              {chartData.length > 0 ? (
                <div className="h-36 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 0, right: 0, left: -24, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1c2444" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: '#5e6789', fontSize: 9 }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fill: '#5e6789', fontSize: 9 }} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(value: number) => formatMoney(value)} />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      <Bar dataKey="in" name="เข้า" fill="#34d399" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="out" name="ออก" fill="#fb7185" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : null}

              {detail && detail.duplicateCount > 0 ? (
                <p className="rounded-lg border border-amber/25 bg-amber/5 px-3 py-2 text-[11px] text-amber">
                  พบรายการที่อาจซ้ำ {detail.duplicateCount} รายการ — กรุณาตรวจสอบก่อนบันทึกบัญชี
                </p>
              ) : null}

              {warnings.length > 0 ? (
                <div className="rounded-lg border border-line bg-panel2/40 p-3">
                  <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-amber">
                    <AlertTriangle className="h-3.5 w-3.5" /> ข้อสังเกตจากการอ่าน
                  </p>
                  <ul className="list-inside list-disc space-y-0.5 text-[10px] text-muted">
                    {warnings.slice(0, 6).map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {transientErrors.length > 0 ? (
                <div className="rounded-lg border border-rose/25 bg-rose/5 p-3">
                  <p className="text-[11px] font-semibold text-rose">รายการที่อ่านไม่สำเร็จ</p>
                  <ul className="mt-1 space-y-0.5 text-[10px] text-rose/80">
                    {transientErrors.slice(0, 5).map((item) => (
                      <li key={`${item.rowIndex}-${item.reason}`}>
                        แถว {item.rowIndex}: {item.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
        </Card>
      </div>

      {statement ? (
        <Card className="mt-5 overflow-hidden">
          <div className="border-b border-line p-3">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
                <Input
                  placeholder="ค้นหารายละเอียด…"
                  className="pl-9"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="จากวันที่" />
              <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="ถึงวันที่" />
              <Select value={direction} onChange={(event) => setDirection(event.target.value)}>
                <option value="">ทุกทิศทาง</option>
                <option value="IN">เงินเข้า</option>
                <option value="OUT">เงินออก</option>
              </Select>
              <div className="flex gap-2">
                <Input
                  type="number"
                  placeholder="ขั้นต่ำ"
                  value={minAmount}
                  onChange={(event) => setMinAmount(event.target.value)}
                />
                <Input
                  type="number"
                  placeholder="สูงสุด"
                  value={maxAmount}
                  onChange={(event) => setMaxAmount(event.target.value)}
                />
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-[11px] text-muted">
                <input
                  type="checkbox"
                  checked={duplicatesOnly}
                  onChange={(event) => setDuplicatesOnly(event.target.checked)}
                  className="h-3.5 w-3.5 rounded border-line bg-panel2 accent-violet"
                />
                แสดงเฉพาะรายการที่อาจซ้ำ
              </label>
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  className="px-3 py-1.5 text-xs"
                  onClick={() => {
                    setQuery('');
                    setFrom('');
                    setTo('');
                    setDirection('');
                    setDuplicatesOnly(false);
                    setMinAmount('');
                    setMaxAmount('');
                    void loadDetail(statement.id, 1);
                  }}
                >
                  ล้างตัวกรอง
                </Button>
                <Button
                  variant="secondary"
                  className="px-3 py-1.5 text-xs"
                  onClick={() => loadDetail(statement.id, 1)}
                  icon={<RefreshCw className="h-3.5 w-3.5" />}
                >
                  ใช้ตัวกรอง
                </Button>
              </div>
            </div>
          </div>

          {loadingDetail ? (
            <Spinner label="กำลังโหลดรายการ…" />
          ) : !detail || detail.data.length === 0 ? (
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title="ไม่พบรายการตามเงื่อนไข"
              description="ลองล้างตัวกรองหรือตรวจสอบว่าไฟล์มีรายการที่อ่านได้"
            />
          ) : (
            <>
              <div className="vexis-scroll">
                <table className="vexis-table">
                  <thead>
                    <tr>
                      <th>วันที่</th>
                      <th>รายละเอียด</th>
                      <th className="text-right">เงินเข้า</th>
                      <th className="text-right">เงินออก</th>
                      <th className="text-right">คงเหลือ</th>
                      <th>สถานะ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.data.map((entry) => (
                      <tr
                        key={entry.id}
                        className={entry.isPossibleDuplicate ? 'bg-amber/5' : undefined}
                      >
                        <td className="whitespace-nowrap font-mono text-[11px] text-muted">
                          {formatDateTime(entry.occurredAt)}
                        </td>
                        <td className="max-w-[280px]">
                          <p className="truncate text-xs text-ink">{entry.description ?? '—'}</p>
                          {entry.parseWarning ? (
                            <p className="text-[10px] text-amber">{entry.parseWarning}</p>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap text-right font-mono text-xs text-mint">
                          {entry.amountIn !== null ? formatMoney(entry.amountIn) : '—'}
                        </td>
                        <td className="whitespace-nowrap text-right font-mono text-xs text-rose">
                          {entry.amountOut !== null ? formatMoney(entry.amountOut) : '—'}
                        </td>
                        <td className="whitespace-nowrap text-right font-mono text-xs text-muted">
                          {formatMoney(entry.balance)}
                        </td>
                        <td>
                          {entry.isPossibleDuplicate ? (
                            <Badge className="border-amber/30 bg-amber/10 text-amber">อาจซ้ำ</Badge>
                          ) : entry.direction ? (
                            <Badge
                              className={
                                entry.direction === 'IN'
                                  ? 'border-mint/25 bg-mint/10 text-mint'
                                  : 'border-rose/25 bg-rose/10 text-rose'
                              }
                            >
                              {entry.direction}
                            </Badge>
                          ) : (
                            <span className="text-[10px] text-faint">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
                <span>
                  หน้า {detail.pagination.page} / {detail.pagination.totalPages} ·{' '}
                  {detail.pagination.total} รายการ
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    className="px-3 py-1.5 text-xs"
                    disabled={detail.pagination.page <= 1}
                    onClick={() => loadDetail(statement.id, detail.pagination.page - 1)}
                  >
                    ก่อนหน้า
                  </Button>
                  <Button
                    variant="secondary"
                    className="px-3 py-1.5 text-xs"
                    disabled={detail.pagination.page >= detail.pagination.totalPages}
                    onClick={() => loadDetail(statement.id, detail.pagination.page + 1)}
                  >
                    ถัดไป
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      ) : null}
    </div>
  );
}


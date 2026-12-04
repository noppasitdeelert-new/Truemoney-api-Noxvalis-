import { useCallback, useEffect, useState } from 'react';
import {
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldQuestion,
  SlidersHorizontal,
} from 'lucide-react';
import { apiGet, apiGetList, apiSend, ApiError } from '../lib/api';
import type {
  ReceivingAccount,
  Slip,
  SlipStatus,
  VerificationLog,
  VerificationOutcome,
} from '../lib/types';
import {
  Badge,
  Button,
  Card,
  DataRow,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  Notice,
  PageHeader,
  Select,
  Spinner,
} from '../components/ui';
import {
  STATUS_META,
  formatDateTime,
  formatMoney,
  statusLabel,
} from '../lib/format';
import { useToast } from '../context/ToastContext';

const STATUS_OPTIONS: SlipStatus[] = [
  'VERIFIED',
  'DUPLICATE',
  'WRONG_ACCOUNT',
  'PENDING',
  'REJECTED',
  'OCR_FAILED',
  'UNVERIFIED',
];

export default function SlipVerificationPage() {
  const toast = useToast();
  const [slips, setSlips] = useState<Slip[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(15);
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState<Slip | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [accounts, setAccounts] = useState<ReceivingAccount[]>([]);
  const [accountId, setAccountId] = useState('');
  const [reference, setReference] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [outcome, setOutcome] = useState<VerificationOutcome | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiGetList<Slip>('/slips/history', {
        page,
        pageSize,
        status: status || undefined,
        q: query || undefined,
      });
      setSlips(response.data);
      setTotal(response.pagination?.total ?? 0);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'โหลดประวัติสลิปไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, status, query]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    apiGet<ReceivingAccount[]>('/accounts')
      .then((res) => setAccounts(res.data))
      .catch(() => undefined);
  }, []);

  async function openDetail(id: string) {
    setDetailLoading(true);
    setSelected(null);
    setOutcome(null);
    setReference('');
    try {
      const response = await apiGet<Slip>(`/slips/${id}`);
      setSelected(response.data);
      setReference(response.data.reference ?? '');
      const account =
        accounts.find((item) => item.id === response.data.receivingAccountId) ??
        accounts.find((item) => item.isPrimary) ??
        accounts[0];
      setAccountId(account?.id ?? '');
    } catch (err) {
      toast.error('โหลดรายละเอียดไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    } finally {
      setDetailLoading(false);
    }
  }

  async function verify() {
    if (!selected) return;
    setVerifying(true);
    try {
      const response = await apiSend<VerificationOutcome>('/slips/verify', 'POST', {
        slipId: selected.id,
        ...(accountId ? { receivingAccountId: accountId } : {}),
        ...(reference.trim() ? { reference: reference.trim() } : {}),
      });
      setOutcome(response.data);
      toast.info(`ผลตรวจสอบ: ${response.data.status}`, response.data.reason);
      const refreshed = await apiGet<Slip>(`/slips/${selected.id}`);
      setSelected(refreshed.data);
      void load();
    } catch (err) {
      toast.error('ตรวจสอบไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    } finally {
      setVerifying(false);
    }
  }

  const totalPages = Math.max(Math.ceil(total / pageSize), 1);

  return (
    <div>
      <PageHeader
        title="Slip Verification"
        eyebrow="Trusted source required"
        subtitle="ตรวจสอบสลิปกับผู้ให้บริการที่ได้รับอนุญาต ระบบใช้เลขอ้างอิงธุรกรรมจากผู้ให้บริการเป็นหลัก และไม่ยืนยันจาก OCR เพียงอย่างเดียว"
        actions={
          <Button variant="secondary" onClick={load} icon={<RefreshCw className="h-4 w-4" />}>
            รีเฟรช
          </Button>
        }
      />

      <Card className="mb-4 p-3">
        <div className="grid gap-2 sm:grid-cols-[1fr_190px_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
            <Input
              placeholder="ค้นหาเลขอ้างอิง ผู้โอน ผู้รับ ธนาคาร…"
              className="pl-9"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">ทุกสถานะ</option>
            {STATUS_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </Select>
          <div className="flex items-center justify-end gap-1.5 rounded-xl border border-line bg-panel2 px-3 text-[11px] text-muted">
            <SlidersHorizontal className="h-3.5 w-3.5" /> {total} รายการ
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {error ? (
          <div className="p-4"><ErrorState message={error} onRetry={load} /></div>
        ) : loading ? (
          <Spinner />
        ) : slips.length === 0 ? (
          <EmptyState
            icon={<ShieldQuestion className="h-5 w-5" />}
            title="ยังไม่มีประวัติการอ่านสลิป"
            description="อัปโหลดสลิปในหน้า Slip Reader เพื่อเริ่มต้นอ่านและตรวจสอบ"
          />
        ) : (
          <div className="vexis-scroll">
            <table className="vexis-table">
              <thead>
                <tr>
                  <th>เวลา</th>
                  <th>ธนาคาร</th>
                  <th>จำนวนเงิน</th>
                  <th>เลขอ้างอิง</th>
                  <th>สถานะ</th>
                  <th className="text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {slips.map((slip) => {
                  const meta = STATUS_META[slip.status];
                  return (
                    <tr key={slip.id}>
                      <td className="whitespace-nowrap text-xs text-muted">
                        {formatDateTime(slip.createdAt)}
                      </td>
                      <td className="text-xs">
                        <p className="text-ink">{slip.bankName ?? '—'}</p>
                        <p className="font-mono text-[10px] text-faint">{slip.bankCode ?? ''}</p>
                      </td>
                      <td className="whitespace-nowrap font-mono text-xs text-ink">
                        {formatMoney(slip.amount, slip.currency)}
                      </td>
                      <td className="max-w-[180px] truncate font-mono text-[10px] text-muted">
                        {slip.reference ?? '—'}
                      </td>
                      <td>
                        <Badge className={meta.className} dot={meta.dot}>
                          {statusLabel(slip.status)}
                        </Badge>
                      </td>
                      <td className="text-right">
                        <Button
                          variant="secondary"
                          className="px-3 py-1.5 text-xs"
                          onClick={() => openDetail(slip.id)}
                          icon={<ShieldCheck className="h-3.5 w-3.5" />}
                        >
                          ตรวจสอบ
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
            <span>
              หน้า {page} / {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="px-3 py-1.5 text-xs"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(current - 1, 1))}
              >
                ก่อนหน้า
              </Button>
              <Button
                variant="secondary"
                className="px-3 py-1.5 text-xs"
                disabled={page >= totalPages}
                onClick={() => setPage((current) => current + 1)}
              >
                ถัดไป
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <Modal
        open={Boolean(selected) || detailLoading}
        onClose={() => setSelected(null)}
        title="ตรวจสอบสลิป"
        description={selected ? `Slip ID: ${selected.id}` : 'กำลังโหลด…'}
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setSelected(null)}>
              ปิด
            </Button>
            <Button
              onClick={verify}
              loading={verifying}
              disabled={!selected}
              icon={<ShieldCheck className="h-4 w-4" />}
            >
              ตรวจสอบกับผู้ให้บริการ
            </Button>
          </>
        }
      >
        {detailLoading ? (
          <Spinner />
        ) : selected ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={STATUS_META[selected.status].className} dot={STATUS_META[selected.status].dot}>
                {selected.status}
              </Badge>
              <span className="text-[11px] text-muted">{formatDateTime(selected.createdAt)}</span>
              {selected.duplicateOfId ? (
                <span className="font-mono text-[10px] text-amber">
                  duplicate of {selected.duplicateOfId.slice(0, 8)}
                </span>
              ) : null}
            </div>

            <div className="grid gap-x-6 sm:grid-cols-2">
              <div>
                <DataRow label="ธนาคาร" value={selected.bankName ?? '—'} />
                <DataRow label="ผู้โอน" value={selected.senderName ?? '—'} />
                <DataRow label="บัญชีผู้โอน" value={selected.senderAccount ?? '—'} />
                <DataRow label="ผู้รับ" value={selected.receiverName ?? '—'} />
              </div>
              <div>
                <DataRow label="บัญชีผู้รับ" value={selected.receiverAccount ?? '—'} />
                <DataRow label="จำนวนเงิน" value={formatMoney(selected.amount, selected.currency)} />
                <DataRow label="วันเวลาทำรายการ" value={formatDateTime(selected.transferAt)} />
                <DataRow
                  label="ความแม่นยำ OCR"
                  value={selected.ocrConfidence !== null ? `${selected.ocrConfidence}%` : '—'}
                />
              </div>
            </div>

            {selected.verificationNote ? (
              <Notice
                tone={selected.status === 'VERIFIED' ? 'success' : selected.status === 'REJECTED' || selected.status === 'DUPLICATE' ? 'warning' : 'info'}
                title="หมายเหตุการตรวจสอบ"
              >
                {selected.verificationNote}
              </Notice>
            ) : null}

            <div className="rounded-xl border border-line bg-panel2/40 p-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                ข้อมูลสำหรับตรวจสอบ
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="บัญชีรับเงิน">
                  <Select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                    <option value="">— ไม่ระบุ —</option>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.label} · {account.accountNumberMasked}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="เลขอ้างอิง (ถ้ามี)" hint="ใช้เมื่อ OCR อ่านเลขอ้างอิงผิด">
                  <Input
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    placeholder="transaction reference"
                  />
                </Field>
              </div>
            </div>

            {outcome ? (
              <Notice
                tone={outcome.status === 'VERIFIED' ? 'success' : outcome.status === 'PENDING' ? 'info' : 'warning'}
                title={`ผลลัพธ์: ${outcome.status}`}
              >
                {outcome.reason}
              </Notice>
            ) : null}

            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                ประวัติการตรวจสอบ
              </p>
              {selected.verificationLogs && selected.verificationLogs.length > 0 ? (
                <ol className="relative space-y-3 border-l border-line pl-4">
                  {selected.verificationLogs.map((log: VerificationLog) => (
                    <li key={log.id} className="relative">
                      <span
                        className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-panel ${STATUS_META[log.status]?.dot ?? 'bg-faint'}`}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10px] text-violet-soft">{log.status}</span>
                        <span className="text-[10px] text-faint">
                          {log.provider ?? 'system'} · {formatDateTime(log.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{log.reason}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-[11px] text-faint">ยังไม่มีบันทึกการตรวจสอบ</p>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

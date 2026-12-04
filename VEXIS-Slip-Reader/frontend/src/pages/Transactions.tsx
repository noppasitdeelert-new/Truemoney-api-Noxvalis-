import { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, RefreshCw, Search } from 'lucide-react';
import { apiGetList, ApiError } from '../lib/api';
import type { Transaction } from '../lib/types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Select,
  Spinner,
} from '../components/ui';
import { formatDateTime, formatMoney } from '../lib/format';

const STATUS_STYLE: Record<string, string> = {
  SUCCESS: 'border-mint/30 bg-mint/10 text-mint',
  PENDING: 'border-cyan/30 bg-cyan/10 text-cyan',
  FAILED: 'border-rose/30 bg-rose/10 text-rose',
  UNKNOWN: 'border-line bg-panel2 text-muted',
};

export default function TransactionsPage() {
  const [items, setItems] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiGetList<Transaction>('/transactions', {
        page,
        pageSize: PAGE_SIZE,
        q: query || undefined,
        status: status || undefined,
      });
      setItems(response.data);
      setTotal(response.pagination?.total ?? 0);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'โหลดธุรกรรมไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [page, query, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1);

  return (
    <div>
      <PageHeader
        title="Transactions"
        eyebrow="Trusted provider ledger"
        subtitle="รายการธุรกรรมที่ได้รับจากผู้ให้บริการตรวจสอบ (ผ่าน Provider API หรือ Webhook) ใช้เป็นแหล่งอ้างอิงในการยืนยันสลิป"
        actions={
          <Button variant="secondary" onClick={load} icon={<RefreshCw className="h-4 w-4" />}>
            รีเฟรช
          </Button>
        }
      />

      <Card className="mb-4 p-3">
        <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
            <Input
              className="pl-9"
              placeholder="ค้นหา transaction id / reference / ชื่อ…"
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
            <option value="SUCCESS">SUCCESS</option>
            <option value="PENDING">PENDING</option>
            <option value="FAILED">FAILED</option>
            <option value="UNKNOWN">UNKNOWN</option>
          </Select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {error ? (
          <div className="p-4"><ErrorState message={error} onRetry={load} /></div>
        ) : loading ? (
          <Spinner />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<ArrowLeftRight className="h-5 w-5" />}
            title="ยังไม่มีธุรกรรมจากผู้ให้บริการ"
            description="เมื่อตั้งค่า Provider และตรวจสอบสลิปสำเร็จ รายการธุรกรรมจะแสดงที่นี่"
          />
        ) : (
          <>
            <div className="vexis-scroll">
              <table className="vexis-table">
                <thead>
                  <tr>
                    <th>เวลาธุรกรรม</th>
                    <th>Provider / Transaction</th>
                    <th>จำนวนเงิน</th>
                    <th>ผู้รับ</th>
                    <th>สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="whitespace-nowrap text-xs text-muted">
                        {formatDateTime(item.occurredAt)}
                      </td>
                      <td>
                        <p className="font-mono text-[11px] text-ink">
                          {item.providerTransactionId}
                        </p>
                        <p className="font-mono text-[10px] text-faint">
                          {item.provider} · {item.reference ?? 'no ref'}
                        </p>
                      </td>
                      <td className="whitespace-nowrap font-mono text-xs text-ink">
                        {formatMoney(item.amount, item.currency)}
                      </td>
                      <td className="text-xs text-muted">
                        <p className="text-ink">{item.receiverName ?? '—'}</p>
                        <p className="font-mono text-[10px]">{item.receiverAccount ?? '—'}</p>
                      </td>
                      <td>
                        <Badge className={STATUS_STYLE[item.status] ?? STATUS_STYLE.UNKNOWN!}>
                          {item.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
              <span>
                หน้า {page} / {totalPages} · {total} รายการ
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
          </>
        )}
      </Card>
    </div>
  );
}

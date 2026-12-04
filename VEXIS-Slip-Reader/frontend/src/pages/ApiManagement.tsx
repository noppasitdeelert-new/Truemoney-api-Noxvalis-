import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  Check,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import { apiGet, apiSend, ApiError } from '../lib/api';
import type { ApiRequestLog, ApiToken, Paginated } from '../lib/types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  Notice,
  PageHeader,
  Spinner,
} from '../components/ui';
import { formatDateTime, formatRelative } from '../lib/format';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';

const SCOPES = [
  ['slips:read', 'อ่านสลิป (OCR)'],
  ['slips:verify', 'ตรวจสอบสลิป'],
  ['slips:history', 'ประวัติสลิป'],
  ['statements:read', 'อ่าน Statement'],
  ['statements:history', 'ประวัติ Statement'],
  ['accounts:read', 'ดูบัญชีรับเงิน'],
  ['accounts:write', 'แก้ไขบัญชีรับเงิน'],
  ['transactions:read', 'ดูธุรกรรม'],
  ['dashboard:read', 'ดู Dashboard'],
  ['tokens:read', 'ดูรายการ Token'],
  ['tokens:write', 'จัดการ Token'],
  ['*', 'ทุกสิทธิ์ (full access)'],
];

interface CreatedToken {
  token: ApiToken;
  plainTextToken: string;
  warning: string;
}

export default function ApiManagementPage() {
  const toast = useToast();
  const { user } = useAuth();
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [logs, setLogs] = useState<ApiRequestLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [limited, setLimited] = useState(false);

  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<string[]>(['slips:read', 'slips:verify']);
  const [rateLimit, setRateLimit] = useState('60');
  const [expiresInDays, setExpiresInDays] = useState('365');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedToken | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiGet<ApiToken[]>('/tokens');
      setTokens(response.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'โหลดรายการ Token ไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    try {
      const response = await apiGet<{ logs: ApiRequestLog[] }>('/dashboard/api-usage');
      setLogs(response.data.logs);
    } catch {
      /* logs are non-critical */
    }
  }, []);

  useEffect(() => {
    void load();
    void loadLogs();
  }, [load, loadLogs]);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (scopes.length === 0) {
      toast.error('กรุณาเลือกอย่างน้อยหนึ่งสิทธิ์');
      return;
    }
    setCreating(true);
    try {
      const response = await apiSend<CreatedToken>('/tokens', 'POST', {
        name: name.trim(),
        scopes,
        rateLimitPerMin: Number(rateLimit) || 60,
        ...(Number(expiresInDays) > 0 ? { expiresInDays: Number(expiresInDays) } : {}),
      });
      setCreated(response.data);
      setModalOpen(false);
      setName('');
      await load();
      toast.success('สร้าง API Token สำเร็จ', 'คัดลอก Token ทันที ระบบจะไม่แสดงซ้ำ');
    } catch (err) {
      toast.error('สร้าง Token ไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  }

  async function toggle(token: ApiToken) {
    try {
      await apiSend(`/tokens/${token.id}`, 'PATCH', { isActive: !token.isActive });
      toast.info(token.isActive ? 'ปิดใช้งาน Token แล้ว' : 'เปิดใช้งาน Token แล้ว');
      await load();
    } catch (err) {
      toast.error('อัปเดตสถานะไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    }
  }

  async function revoke(token: ApiToken) {
    if (!window.confirm(`เพิกถอน Token "${token.name}" ? การเรียก API ด้วย Token นี้จะหยุดทันที`)) return;
    try {
      await apiSend(`/tokens/${token.id}`, 'DELETE');
      toast.success('เพิกถอน Token แล้ว');
      await load();
    } catch (err) {
      toast.error('เพิกถอนไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    }
  }

  async function copyToken() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.plainTextToken);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('คัดลอกไม่สำเร็จ', 'กรุณาคัดลอกด้วยตนเอง');
    }
  }

  const isAdmin = user?.role === 'ADMIN';

  return (
    <div>
      <PageHeader
        title="API Management"
        eyebrow="Bearer · sha256"
        subtitle="สร้างและจัดการ API Token พร้อมสิทธิ์ (scopes) วันหมดอายุ และ rate limit ต่อนาที ระบบเก็บเฉพาะ hash ของ Token"
        actions={
          <>
            <Button variant="secondary" onClick={load} icon={<RefreshCw className="h-4 w-4" />}>
              รีเฟรช
            </Button>
            <Button
              onClick={() => {
                if (!isAdmin) {
                  toast.error('ต้องเป็นผู้ดูแลระบบ (ADMIN) จึงจะสร้าง Token ได้');
                  return;
                }
                setModalOpen(true);
              }}
              icon={<Plus className="h-4 w-4" />}
            >
              สร้าง Token
            </Button>
          </>
        }
      />

      <div className="mb-4">
        <Notice tone="info" title="วิธีเรียกใช้งาน">
          <code className="font-mono text-[11px]">Authorization: Bearer vex_xxxxxxxx</code> — Token
          จะแสดงแบบเต็มเพียงครั้งแรกหลังสร้างเท่านั้น
        </Notice>
      </div>

      <Card className="overflow-hidden">
        {error ? (
          <div className="p-4"><ErrorState message={error} onRetry={load} /></div>
        ) : loading ? (
          <Spinner />
        ) : tokens.length === 0 ? (
          <EmptyState
            icon={<KeyRound className="h-5 w-5" />}
            title="ยังไม่มี API Token"
            description="สร้าง Token เพื่อให้ระบบภายนอกเรียก API ได้อย่างปลอดภัย"
          />
        ) : (
          <div className="vexis-scroll">
            <table className="vexis-table">
              <thead>
                <tr>
                  <th>ชื่อ</th>
                  <th>Token</th>
                  <th>สิทธิ์</th>
                  <th>Rate limit</th>
                  <th>ใช้งานล่าสุด</th>
                  <th>หมดอายุ</th>
                  <th>สถานะ</th>
                  <th className="text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {tokens.map((token) => (
                  <tr key={token.id}>
                    <td>
                      <p className="text-xs text-ink">{token.name}</p>
                      <p className="font-mono text-[10px] text-faint">
                        {token.requestCount ?? 0} requests
                      </p>
                    </td>
                    <td className="font-mono text-[11px] text-muted">{token.tokenPrefix}••••</td>
                    <td className="max-w-[190px]">
                      <div className="flex flex-wrap gap-1">
                        {token.scopes.slice(0, 3).map((scope) => (
                          <span
                            key={scope}
                            className="rounded border border-line bg-panel2 px-1.5 py-0.5 font-mono text-[9px] text-muted"
                          >
                            {scope}
                          </span>
                        ))}
                        {token.scopes.length > 3 ? (
                          <span className="font-mono text-[9px] text-faint">
                            +{token.scopes.length - 3}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="font-mono text-[11px] text-muted">{token.rateLimitPerMin}/min</td>
                    <td className="whitespace-nowrap text-[11px] text-muted">
                      {token.lastUsedAt ? formatRelative(token.lastUsedAt) : 'ยังไม่เคยใช้'}
                    </td>
                    <td className="whitespace-nowrap text-[11px] text-muted">
                      {token.expiresAt ? formatDateTime(token.expiresAt) : 'ไม่มีวันหมดอายุ'}
                    </td>
                    <td>
                      {token.revokedAt ? (
                        <Badge className="border-rose/30 bg-rose/10 text-rose">REVOKED</Badge>
                      ) : token.isActive ? (
                        <Badge className="border-mint/30 bg-mint/10 text-mint" dot="bg-mint">
                          ACTIVE
                        </Badge>
                      ) : (
                        <Badge className="border-line bg-panel2 text-faint">DISABLED</Badge>
                      )}
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          className="px-2 py-1 text-[10px]"
                          onClick={() => toggle(token)}
                          disabled={Boolean(token.revokedAt) || !isAdmin}
                          icon={
                            token.isActive ? (
                              <ShieldOff className="h-3 w-3" />
                            ) : (
                              <Activity className="h-3 w-3" />
                            )
                          }
                        >
                          {token.isActive ? 'ปิด' : 'เปิด'}
                        </Button>
                        <Button
                          variant="ghost"
                          className="px-2 py-1 text-[10px] text-rose/80 hover:text-rose"
                          onClick={() => revoke(token)}
                          disabled={Boolean(token.revokedAt) || !isAdmin}
                          icon={<Trash2 className="h-3 w-3" />}
                        >
                          เพิกถอน
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="mt-5 overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-ink">Request Logs (ล่าสุด)</h2>
          <button
            type="button"
            onClick={loadLogs}
            className="text-[11px] text-violet-soft hover:underline"
          >
            รีเฟรช
          </button>
        </div>
        {logs.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-faint">ยังไม่มีบันทึกการเรียก API</p>
        ) : (
          <div className="vexis-scroll">
            <table className="vexis-table">
              <thead>
                <tr>
                  <th>เวลา</th>
                  <th>Token</th>
                  <th>Method</th>
                  <th>Path</th>
                  <th>Status</th>
                                        <th>เวลาตอบสนอง</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap text-[10px] text-muted">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="font-mono text-[10px] text-muted">
                      {log.apiToken ? `${log.apiToken.tokenPrefix}…` : 'session'}
                    </td>
                    <td className="font-mono text-[10px] text-violet-soft">{log.method}</td>
                    <td className="max-w-[220px] truncate font-mono text-[10px] text-muted">
                      {log.path}
                    </td>
                    <td>
                      <span
                        className={`font-mono text-[10px] ${
                          log.statusCode < 400 ? 'text-mint' : 'text-rose'
                        }`}
                      >
                        {log.statusCode}
                      </span>
                    </td>
                    <td className="font-mono text-[10px] text-muted">{log.durationMs} ms</td>
                    <td className="font-mono text-[10px] text-faint">{log.ip ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="สร้าง API Token"
        description="กำหนดสิทธิ์ให้น้อยที่สุดเท่าที่จำเป็น"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              ยกเลิก
            </Button>
            <Button onClick={create} loading={creating} icon={<KeyRound className="h-4 w-4" />}>
              สร้าง Token
            </Button>
          </>
        }
      >
        <form onSubmit={create} className="space-y-3">
          <Field label="ชื่อ Token">
            <Input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="POS integration / Mobile app"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Rate limit (requests/นาที)">
              <Input
                type="number"
                min={1}
                max={10000}
                value={rateLimit}
                onChange={(event) => setRateLimit(event.target.value)}
              />
            </Field>
            <Field label="อายุ Token (วัน)" hint="0 = ไม่มีวันหมดอายุ">
              <Input
                type="number"
                min={0}
                value={expiresInDays}
                onChange={(event) => setExpiresInDays(event.target.value)}
              />
            </Field>
          </div>
          <div>
            <p className="vexis-label">สิทธิ์การใช้งาน (scopes)</p>
            <div className="grid max-h-52 gap-1.5 overflow-y-auto rounded-xl border border-line bg-panel2/50 p-2.5 sm:grid-cols-2">
              {SCOPES.map(([scope, description]) => (
                <label
                  key={scope}
                  className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-[11px] hover:bg-white/5"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-3.5 w-3.5 accent-violet"
                    checked={scopes.includes(scope)}
                    onChange={(event) =>
                      setScopes((current) =>
                        event.target.checked
                          ? [...current, scope]
                          : current.filter((item) => item !== scope),
                      )
                    }
                  />
                  <span>
                    <span className="block font-mono text-ink">{scope}</span>
                    <span className="block text-[10px] text-faint">{description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(created)}
        onClose={() => {
          setCreated(null);
          setCopied(false);
        }}
        title="คัดลอก API Token ของคุณ"
        description="Token นี้จะไม่ถูกแสดงอีก ระบบเก็บเฉพาะ hash ในฐานข้อมูล"
        footer={
          <Button onClick={() => { setCreated(null); setCopied(false); }}>
            เก็บ Token แล้ว
          </Button>
        }
      >
        {created ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-xl border border-mint/30 bg-mint/5 p-3">
              <code className="min-w-0 flex-1 break-all font-mono text-[11px] text-mint">
                {created.plainTextToken}
              </code>
              <Button
                variant="secondary"
                className="shrink-0 px-2 py-1.5 text-[11px]"
                onClick={copyToken}
                icon={copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              >
                {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
              </Button>
            </div>
            <Notice tone="warning" title="สำคัญ">
              {created.warning} หากทำหาย ต้องสร้าง Token ใหม่และเพิกถอนอันเดิม
            </Notice>
            <div className="text-[11px] text-muted">
              ตัวอย่างการเรียก:{' '}
              <code className="font-mono text-ink">
                curl -H "Authorization: Bearer {created.token.tokenPrefix}…" /api/v1/slips/history
              </code>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

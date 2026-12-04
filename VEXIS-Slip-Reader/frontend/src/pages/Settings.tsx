import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Cpu,
  Database,
  KeyRound,
  Lock,
  ScrollText,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiGet, apiGetList, apiSend, ApiError } from '../lib/api';
import type { AuditLog, SystemInfo, User } from '../lib/types';
import {
  Badge,
  Button,
  Card,
  DataRow,
  ErrorState,
  Field,
  Input,
  Modal,
  Notice,
  PageHeader,
  Select,
  Spinner,
} from '../components/ui';
import { formatDateTime } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

type Tab = 'general' | 'security' | 'users' | 'audit';

export default function SettingsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('general');
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [error, setError] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [audit, setAudit] = useState<AuditLog[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changing, setChanging] = useState(false);

  const [userModal, setUserModal] = useState(false);
  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', role: 'ANALYST' });
  const [creatingUser, setCreatingUser] = useState(false);

  const isAdmin = user?.role === 'ADMIN';

  useEffect(() => {
    apiGet<SystemInfo>('/system/info')
      .then((response) => setInfo(response.data))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'โหลดข้อมูลระบบไม่สำเร็จ'));
  }, []);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingUsers(true);
    try {
      const response = await apiGet<User[]>('/users');
      setUsers(response.data);
    } catch (err) {
      toast.error('โหลดผู้ใช้ไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    } finally {
      setLoadingUsers(false);
    }
  }, [isAdmin, toast]);

  const loadAudit = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const response = await apiGetList<AuditLog>('/audit-logs', { pageSize: 40 });
      setAudit(response.data);
    } catch (err) {
      toast.error('โหลด audit log ไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    }
  }, [isAdmin, toast]);

  useEffect(() => {
    if (tab === 'users') void loadUsers();
    if (tab === 'audit') void loadAudit();
  }, [tab, loadUsers, loadAudit]);

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error('รหัสผ่านใหม่ไม่ตรงกัน');
      return;
    }
    setChanging(true);
    try {
      await apiSend('/auth/change-password', 'POST', {
        currentPassword,
        newPassword,
      });
      toast.success('เปลี่ยนรหัสผ่านแล้ว');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      toast.error('เปลี่ยนรหัสผ่านไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    } finally {
      setChanging(false);
    }
  }

  async function createUser(event: FormEvent) {
    event.preventDefault();
    setCreatingUser(true);
    try {
      await apiSend('/users', 'POST', newUser);
      toast.success('สร้างผู้ใช้แล้ว');
      setUserModal(false);
      setNewUser({ name: '', email: '', password: '', role: 'ANALYST' });
      await loadUsers();
    } catch (err) {
      toast.error('สร้างผู้ใช้ไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    } finally {
      setCreatingUser(false);
    }
  }

  async function toggleUser(target: User) {
    try {
      await apiSend(`/users/${target.id}`, 'PATCH', { isActive: !target.isActive });
      await loadUsers();
      toast.info(target.isActive ? 'ปิดใช้งานผู้ใช้แล้ว' : 'เปิดใช้งานผู้ใช้แล้ว');
    } catch (err) {
      toast.error('อัปเดตผู้ใช้ไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    }
  }

  const tabs: Array<{ key: Tab; label: string; icon: typeof Cpu }> = [
    { key: 'general', label: 'ข้อมูลระบบ', icon: Cpu },
    { key: 'security', label: 'ความปลอดภัย', icon: Lock },
    ...(isAdmin
      ? ([
          { key: 'users', label: 'ผู้ใช้งาน', icon: Users },
          { key: 'audit', label: 'Audit Log', icon: ScrollText },
        ] as Array<{ key: Tab; label: string; icon: typeof Cpu }>)
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="Settings"
        eyebrow="System configuration"
        subtitle="ข้อมูลระบบ สถานะผู้ให้บริการ การจัดการผู้ใช้ และบันทึกการใช้งานสำหรับผู้ดูแล"
      />

      <div className="mb-4 flex flex-wrap gap-1.5">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                tab === item.key
                  ? 'border-violet/50 bg-violet/10 text-ink'
                  : 'border-line bg-panel2/60 text-muted hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {item.label}
            </button>
          );
        })}
      </div>

      {error ? <ErrorState message={error} /> : null}

      {tab === 'general' ? (
        !info ? (
          <Spinner />
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-4">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
                <Cpu className="h-4 w-4 text-violet-soft" /> แอปพลิเคชัน
              </h2>
              <DataRow label="ชื่อระบบ" value={info.app.name} />
              <DataRow label="เจ้าของ" value={info.app.owner} />
              <DataRow label="เวอร์ชัน" value={info.app.version} />
              <DataRow label="Environment" value={info.app.environment} />
              <DataRow label="เริ่มทำงานเมื่อ" value={formatDateTime(info.app.startedAt)} />
            </Card>

            <Card className="p-4">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
                <ShieldCheck className="h-4 w-4 text-mint" /> การตรวจสอบ
              </h2>
              <DataRow
                label="สถานะ Provider"
                value={
                  <Badge
                    className={
                      info.verification.configured
                        ? 'border-mint/30 bg-mint/10 text-mint'
                        : 'border-amber/30 bg-amber/10 text-amber'
                    }
                  >
                    {info.verification.configured ? 'CONFIGURED' : 'NOT CONFIGURED'}
                  </Badge>
                }
              />
              <DataRow label="โหมด" value={info.verification.mode} />
              <DataRow label="Provider" value={info.verification.provider} />
              <DataRow label="บังคับตรวจบัญชีปลายทาง" value={info.verification.requireDestinationAccount ? 'ใช่' : 'ไม่'} />
              <DataRow label="ช่วงเวลาที่ยอมรับ" value={`${info.verification.maxAgeHours} ชั่วโมง`} />
              <DataRow label="ส่วนต่างจำนวนเงิน" value={`±${info.verification.amountTolerance}`} />
              <DataRow label="Auto verify หลังอ่าน" value={info.verification.autoVerifyOnRead ? 'เปิด' : 'ปิด'} />
            </Card>

            <Card className="p-4">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
                <Database className="h-4 w-4 text-cyan" /> OCR & Storage
              </h2>
              <DataRow label="OCR Engine" value={info.ocr.engine} />
              <DataRow label="ภาษา" value={info.ocr.languages} />
              <DataRow label="Lang path" value={info.ocr.langPath ?? 'CDN (tesseract.js)'} />
              <DataRow label="Upload dir" value={<span className="font-mono break-all">{info.storage.uploadDir}</span>} />
              <DataRow
                label="เขียนไฟล์ได้"
                value={
                  <span className={info.storage.writable ? 'text-mint' : 'text-rose'}>
                    {info.storage.writable ? 'YES' : 'NO'}
                  </span>
                }
              />
              <DataRow label="ขนาดสลิปสูงสุด" value={`${info.limits.maxSlipUploadMb} MB`} />
              <DataRow label="ขนาด Statement สูงสุด" value={`${info.limits.maxStatementUploadMb} MB`} />
            </Card>

            <Card className="p-4 lg:col-span-3">
              <Notice tone="info" title="การตั้งค่า Provider">
                ระบบนี้ไม่ยืนยันการโอนเงินจาก OCR ต้องตั้งค่า{' '}
                <code className="font-mono">PROVIDER_MODE=http</code> พร้อม URL และคีย์ของผู้ให้บริการที่ได้รับอนุญาต
                ดูรายละเอียดสัญญา API ใน <code className="font-mono">docs/PROVIDER.md</code>
              </Notice>
            </Card>
          </div>
        )
      ) : null}

      {tab === 'security' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
              <KeyRound className="h-4 w-4 text-violet-soft" /> เปลี่ยนรหัสผ่าน
            </h2>
            <form onSubmit={changePassword} className="space-y-3">
              <Field label="รหัสผ่านปัจจุบัน">
                <Input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                />
              </Field>
              <Field label="รหัสผ่านใหม่" hint="อย่างน้อย 10 ตัวอักษร">
                <Input
                  type="password"
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
              </Field>
              <Field label="ยืนยันรหัสผ่านใหม่">
                <Input
                  type="password"
                  required
                  minLength={10}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </Field>
              <Button type="submit" loading={changing}>
                บันทึกรหัสผ่านใหม่
              </Button>
            </form>
          </Card>

          <Card className="p-4">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldCheck className="h-4 w-4 text-mint" /> มาตรการความปลอดภัยที่ใช้งาน
            </h2>
            <ul className="space-y-2 text-[11px] leading-relaxed text-muted">
              {[
                'API Token จัดเก็บเป็น SHA-256 hash และแสดง Plain text เพียงครั้งเดียว',
                'Rate limiting ระดับ IP และระดับ Token',
                'ตรวจสอบ MIME Type จากเนื้อหาไฟล์ (magic bytes) และจำกัดขนาดไฟล์',
                'บันทึก Audit Log สำหรับการกระทำสำคัญของผู้ดูแล',
                'ป้องกัน SQL Injection ด้วย Prisma parameterized queries',
                'ไฟล์อัปโหลดใช้ชื่อสุ่ม UUID และถูกเก็บนอก public directory',
                'ตรวจสอบ HMAC signature ของ Webhook จากผู้ให้บริการ',
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-mint" />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-4 text-[10px] text-faint">
              JWT หมดอายุใน {info?.security.jwtExpiresIn ?? '12h'} · rate limit รวม{' '}
              {info?.limits.rateLimitPerMin ?? '—'} req/min/IP
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'users' ? (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-sm font-semibold text-ink">ผู้ใช้งานและสิทธิ์</h2>
            <Button className="px-3 py-1.5 text-xs" onClick={() => setUserModal(true)}>
              เพิ่มผู้ใช้
            </Button>
          </div>
          {loadingUsers ? (
            <Spinner />
          ) : (
            <div className="vexis-scroll">
              <table className="vexis-table">
                <thead>
                  <tr>
                    <th>ชื่อ</th>
                    <th>อีเมล</th>
                    <th>สิทธิ์</th>
                    <th>เข้าสู่ระบบล่าสุด</th>
                    <th>สถานะ</th>
                    <th className="text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((item) => (
                    <tr key={item.id}>
                      <td className="text-xs text-ink">{item.name}</td>
                      <td className="text-xs text-muted">{item.email}</td>
                      <td>
                        <Badge className="border-line bg-panel2 text-muted">{item.role}</Badge>
                      </td>
                      <td className="whitespace-nowrap text-[11px] text-muted">
                        {item.lastLoginAt ? formatDateTime(item.lastLoginAt) : '—'}
                      </td>
                      <td>
                        {item.isActive ? (
                          <Badge className="border-mint/30 bg-mint/10 text-mint">ACTIVE</Badge>
                        ) : (
                          <Badge className="border-line bg-panel2 text-faint">DISABLED</Badge>
                        )}
                      </td>
                      <td className="text-right">
                        <Button
                          variant="ghost"
                          className="px-2 py-1 text-[10px]"
                          disabled={item.id === user?.id}
                          onClick={() => toggleUser(item)}
                        >
                          {item.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === 'audit' ? (
        <Card className="overflow-hidden">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-sm font-semibold text-ink">Audit Log</h2>
          </div>
          {audit.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-faint">ยังไม่มีบันทึก</p>
          ) : (
            <div className="vexis-scroll max-h-[65dvh] overflow-y-auto">
              <table className="vexis-table">
                <thead>
                  <tr>
                    <th>เวลา</th>
                    <th>ผู้กระทำ</th>
                    <th>การกระทำ</th>
                    <th>Entity</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.map((log) => (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap text-[10px] text-muted">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="text-[10px] text-muted">
                        {log.actor?.email ?? log.actorType}
                      </td>
                      <td className="font-mono text-[10px] text-violet-soft">{log.action}</td>
                      <td className="font-mono text-[10px] text-faint">
                        {log.entityType ?? '—'}
                        {log.entityId ? `:${log.entityId.slice(0, 8)}` : ''}
                      </td>
                      <td className="font-mono text-[10px] text-faint">{log.ip ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      <Modal
        open={userModal}
        onClose={() => setUserModal(false)}
        title="เพิ่มผู้ใช้งาน"
        description="ผู้ใช้ใหม่จะเข้าสู่ระบบด้วยอีเมลและรหัสผ่านนี้"
        footer={
          <>
            <Button variant="ghost" onClick={() => setUserModal(false)}>
              ยกเลิก
            </Button>
            <Button loading={creatingUser} onClick={(event) => createUser(event as unknown as FormEvent)}>
              สร้างผู้ใช้
            </Button>
          </>
        }
      >
        <form onSubmit={createUser} className="space-y-3">
          <Field label="ชื่อ">
            <Input
              required
              value={newUser.name}
              onChange={(event) => setNewUser({ ...newUser, name: event.target.value })}
            />
          </Field>
          <Field label="อีเมล">
            <Input
              type="email"
              required
              value={newUser.email}
              onChange={(event) => setNewUser({ ...newUser, email: event.target.value })}
            />
          </Field>
          <Field label="รหัสผ่าน" hint="อย่างน้อย 10 ตัวอักษร">
            <Input
              type="password"
              required
              minLength={10}
              value={newUser.password}
              onChange={(event) => setNewUser({ ...newUser, password: event.target.value })}
            />
          </Field>
          <Field label="สิทธิ์">
            <Select
              value={newUser.role}
              onChange={(event) => setNewUser({ ...newUser, role: event.target.value })}
            >
              <option value="VIEWER">VIEWER — ดูข้อมูลเท่านั้น</option>
              <option value="ANALYST">ANALYST — จัดการสลิปและบัญชี</option>
              <option value="ADMIN">ADMIN — จัดการทุกอย่าง</option>
            </Select>
          </Field>
        </form>
      </Modal>
    </div>
  );
}

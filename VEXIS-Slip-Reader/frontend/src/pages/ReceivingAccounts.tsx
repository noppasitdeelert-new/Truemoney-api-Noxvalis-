import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BadgeCheck,
  Building2,
  CircleSlash,
  Landmark,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Star,
} from 'lucide-react';
import { apiGet, apiSend, ApiError } from '../lib/api';
import type { ReceivingAccount } from '../lib/types';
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
import { formatDateTime } from '../lib/format';
import { useToast } from '../context/ToastContext';

interface AccountForm {
  label: string;
  bankCode: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  promptpayId: string;
  isPrimary: boolean;
  isActive: boolean;
}

const EMPTY_FORM: AccountForm = {
  label: '',
  bankCode: '',
  bankName: '',
  accountName: '',
  accountNumber: '',
  promptpayId: '',
  isPrimary: false,
  isActive: true,
};

const BANKS = [
  ['KBANK', 'Kasikornbank (KBank)'],
  ['SCB', 'Siam Commercial Bank (SCB)'],
  ['BBL', 'Bangkok Bank (BBL)'],
  ['KTB', 'Krungthai Bank (KTB)'],
  ['TTB', 'TTB Bank'],
  ['GSB', 'Government Savings Bank (GSB)'],
  ['BAY', 'Bank of Ayudhya (Krungsri)'],
  ['KKP', 'Kiatnakin Phatra Bank'],
  ['BAAC', 'Bank for Agriculture (BAAC)'],
  ['GHB', 'Government Housing Bank (GHB)'],
  ['PROMPTPAY', 'PromptPay'],
];

export default function ReceivingAccountsPage() {
  const toast = useToast();
  const [accounts, setAccounts] = useState<ReceivingAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ReceivingAccount | null>(null);
  const [form, setForm] = useState<AccountForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiGet<ReceivingAccount[]>('/accounts', { includeInactive: 'true' });
      setAccounts(response.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'โหลดบัญชีไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(account: ReceivingAccount) {
    setEditing(account);
    setForm({
      label: account.label,
      bankCode: account.bankCode,
      bankName: account.bankName,
      accountName: account.accountName,
      accountNumber: account.accountNumber,
      promptpayId: account.promptpayId ?? '',
      isPrimary: account.isPrimary,
      isActive: account.isActive,
    });
    setFormError('');
    setModalOpen(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        ...form,
        promptpayId: form.promptpayId.trim() || null,
      };
      if (editing) {
        await apiSend(`/accounts/${editing.id}`, 'PATCH', payload);
        toast.success('แก้ไขบัญชีแล้ว');
      } else {
        await apiSend('/accounts', 'POST', payload);
        toast.success('เพิ่มบัญชีรับเงินแล้ว');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'บันทึกบัญชีไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  async function verify(account: ReceivingAccount) {
    try {
      const response = await apiSend<{ account: ReceivingAccount; check: { reason: string } }>(
        `/accounts/${account.id}/verify`,
        'POST',
      );
      toast.success('ตรวจสอบบัญชีสำเร็จ', response.data.check.reason);
      await load();
    } catch (err) {
      toast.error('ตรวจสอบบัญชีไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    }
  }

  async function toggleActive(account: ReceivingAccount) {
    try {
      await apiSend(`/accounts/${account.id}`, 'PATCH', { isActive: !account.isActive });
      toast.info(!account.isActive ? 'เปิดใช้งานบัญชีแล้ว' : 'ปิดใช้งานบัญชีแล้ว');
      await load();
    } catch (err) {
      toast.error('อัปเดตสถานะไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    }
  }

  async function setPrimary(account: ReceivingAccount) {
    try {
      await apiSend(`/accounts/${account.id}`, 'PATCH', { isPrimary: true });
      toast.success('ตั้งเป็นบัญชีหลักแล้ว');
      await load();
    } catch (err) {
      toast.error('ตั้งบัญชีหลักไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    }
  }

  return (
    <div>
      <PageHeader
        title="Receiving Accounts"
        eyebrow="Destination accounts"
        subtitle="จัดการบัญชีรับเงินที่ใช้ตรวจสอบบัญชีปลายทางของสลิป รองรับ PromptPay เมื่อผู้ให้บริการรองรับ"
        actions={
          <>
            <Button variant="secondary" onClick={load} icon={<RefreshCw className="h-4 w-4" />}>
              รีเฟรช
            </Button>
            <Button onClick={openCreate} icon={<Plus className="h-4 w-4" />}>
              เพิ่มบัญชี
            </Button>
          </>
        }
      />

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : loading ? (
        <Spinner />
      ) : accounts.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Landmark className="h-5 w-5" />}
            title="ยังไม่มีบัญชีรับเงิน"
            description="เพิ่มบัญชีธนาคารที่ใช้รับเงิน เพื่อใช้ตรวจสอบบัญชีปลายทางของสลิป"
            action={<Button onClick={openCreate} icon={<Plus className="h-4 w-4" />}>เพิ่มบัญชีแรก</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {accounts.map((account) => (
            <Card key={account.id} className={`p-4 ${account.isActive ? '' : 'opacity-60'}`}>
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet/30 bg-violet/10 text-violet-soft">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">{account.label}</p>
                    <p className="font-mono text-[10px] text-faint">
                      {account.bankCode} · {account.bankName}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {account.isPrimary ? (
                    <Badge className="border-violet/30 bg-violet/10 text-violet-soft" dot="bg-violet-soft">
                      PRIMARY
                    </Badge>
                  ) : null}
                  {!account.isActive ? (
                    <Badge className="border-line bg-panel2 text-faint">DISABLED</Badge>
                  ) : null}
                </div>
              </div>

              <p className="font-mono text-lg tracking-wider text-ink">
                {account.accountNumberMasked}
              </p>
              <p className="text-xs text-muted">{account.accountName}</p>
              {account.promptpayId ? (
                <p className="mt-1 font-mono text-[10px] text-cyan">PromptPay: {account.promptpayId}</p>
              ) : null}

              <div className="mt-3 flex items-center gap-1.5 text-[10px]">
                {account.verifiedAt ? (
                  <span className="flex items-center gap-1 text-mint">
                    <BadgeCheck className="h-3.5 w-3.5" /> ตรวจสอบแล้ว {formatDateTime(account.verifiedAt)}
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-faint">
                    <CircleSlash className="h-3.5 w-3.5" />{' '}
                    {account.verificationNote ?? 'ยังไม่ตรวจสอบกับผู้ให้บริการ'}
                  </span>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                <Button
                  variant="secondary"
                  className="px-2.5 py-1.5 text-[11px]"
                  onClick={() => openEdit(account)}
                  icon={<Pencil className="h-3 w-3" />}
                >
                  แก้ไข
                </Button>
                <Button
                  variant="ghost"
                  className="px-2.5 py-1.5 text-[11px]"
                  onClick={() => verify(account)}
                  icon={<BadgeCheck className="h-3 w-3" />}
                >
                  ตรวจสอบบัญชี
                </Button>
                {!account.isPrimary && account.isActive ? (
                  <Button
                    variant="ghost"
                    className="px-2.5 py-1.5 text-[11px]"
                    onClick={() => setPrimary(account)}
                    icon={<Star className="h-3 w-3" />}
                  >
                    ตั้งเป็นหลัก
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  className="ml-auto px-2.5 py-1.5 text-[11px]"
                  onClick={() => toggleActive(account)}
                  icon={<Power className="h-3 w-3" />}
                >
                  {account.isActive ? 'ปิด' : 'เปิด'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'แก้ไขบัญชีรับเงิน' : 'เพิ่มบัญชีรับเงิน'}
        description="เลขบัญชีจะถูกเก็บแบบเต็มในฐานข้อมูล แต่แสดงผลแบบปิดบางส่วนบนหน้าจอ"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              ยกเลิก
            </Button>
            <Button onClick={(event) => save(event as unknown as FormEvent)} loading={saving}>
              บันทึก
            </Button>
          </>
        }
      >
        <form onSubmit={save} className="space-y-3">
          <Field label="ชื่อบัญชี (label)">
            <Input
              required
              value={form.label}
              onChange={(event) => setForm({ ...form, label: event.target.value })}
              placeholder="บัญชีหลักร้าน VEXIS"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="ธนาคาร">
              <select
                className="vexis-input"
                value={form.bankCode}
                onChange={(event) => {
                  const code = event.target.value;
                  const bank = BANKS.find(([value]) => value === code);
                  setForm({ ...form, bankCode: code, bankName: bank?.[1] ?? form.bankName });
                }}
                required
              >
                <option value="">— เลือกธนาคาร —</option>
                {BANKS.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="ชื่อเจ้าของบัญชี">
              <Input
                required
                value={form.accountName}
                onChange={(event) => setForm({ ...form, accountName: event.target.value })}
                placeholder="นาย นิวเกมเมอร์"
              />
            </Field>
          </div>
          <Field label="เลขบัญชี / PromptPay">
            <Input
              required
              value={form.accountNumber}
              onChange={(event) => setForm({ ...form, accountNumber: event.target.value })}
              placeholder="123-4-56789-0"
              inputMode="numeric"
            />
          </Field>
          <Field label="PromptPay ID (ถ้ามี)" hint="เบอร์โทรหรือเลขบัตรประชาชน">
            <Input
              value={form.promptpayId}
              onChange={(event) => setForm({ ...form, promptpayId: event.target.value })}
              placeholder="0812345678"
            />
          </Field>
          <div className="flex flex-wrap gap-4 pt-1 text-xs text-muted">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.isPrimary}
                onChange={(event) => setForm({ ...form, isPrimary: event.target.checked })}
                className="h-3.5 w-3.5 accent-violet"
              />
              บัญชีหลัก
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
                className="h-3.5 w-3.5 accent-violet"
              />
              เปิดใช้งาน
            </label>
          </div>
          {formError ? <Notice tone="danger" title="บันทึกไม่สำเร็จ">{formError}</Notice> : null}
        </form>
      </Modal>
    </div>
  );
}

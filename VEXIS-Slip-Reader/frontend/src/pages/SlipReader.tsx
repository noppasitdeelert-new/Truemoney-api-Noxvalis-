import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileImage,
  ImageUp,
  ScanLine,
  ShieldCheck,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { apiGet, apiSend, apiUpload, ApiError } from '../lib/api';
import type {
  ReceivingAccount,
  SlipReadResponse,
  VerificationOutcome,
} from '../lib/types';
import {
  Badge,
  Button,
  Card,
  DataRow,
  ErrorState,
  Field,
  Notice,
  PageHeader,
  Select,
} from '../components/ui';
import { STATUS_META, formatDateTime, formatMoney } from '../lib/format';
import { useToast } from '../context/ToastContext';

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_MB = 8;

export default function SlipReaderPage() {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<SlipReadResponse | null>(null);
  const [verification, setVerification] = useState<VerificationOutcome | null>(null);
  const [accounts, setAccounts] = useState<ReceivingAccount[]>([]);
  const [accountId, setAccountId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiGet<ReceivingAccount[]>('/accounts')
      .then((res) => {
        setAccounts(res.data);
        const primary = res.data.find((account) => account.isPrimary) ?? res.data[0];
        if (primary) setAccountId(primary.id);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pickFile = useCallback(
    (candidate: File | undefined) => {
      if (!candidate) return;
      setError('');
      if (!ACCEPTED.includes(candidate.type)) {
        setError('รองรับเฉพาะไฟล์ JPG, JPEG, PNG และ WebP');
        return;
      }
      if (candidate.size > MAX_MB * 1024 * 1024) {
        setError(`ไฟล์ต้องมีขนาดไม่เกิน ${MAX_MB} MB`);
        return;
      }
      setResult(null);
      setVerification(null);
      setFile(candidate);
    },
    [],
  );

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    pickFile(event.dataTransfer.files?.[0]);
  }

  async function readSlip() {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const response = await apiUpload<SlipReadResponse>('/slips/read', file, {
        ...(accountId ? { receivingAccountId: accountId } : {}),
      });
      setResult(response.data);
      setVerification(response.data.verification);
      if (response.data.ocr.success) {
        toast.success('อ่านข้อความจากสลิปสำเร็จ', 'ตรวจสอบข้อมูลที่อ่านได้ก่อนยืนยันกับผู้ให้บริการ');
      } else {
        toast.error('OCR อ่านข้อความไม่สำเร็จ', response.data.ocr.error ?? undefined);
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'อัปโหลดสลิปไม่สำเร็จ';
      setError(message);
      toast.error('อัปโหลดไม่สำเร็จ', message);
    } finally {
      setUploading(false);
    }
  }

  async function verify() {
    if (!result) return;
    setUploading(true);
    try {
      const response = await apiSend<VerificationOutcome>('/slips/verify', 'POST', {
        slipId: result.slip.id,
        ...(accountId ? { receivingAccountId: accountId } : {}),
      });
      setVerification(response.data);
      toast.info(
        `ผลตรวจสอบ: ${response.data.status}`,
        response.data.reason,
      );
    } catch (err) {
      toast.error('ตรวจสอบไม่สำเร็จ', err instanceof ApiError ? err.message : undefined);
    } finally {
      setUploading(false);
    }
  }

  const status = verification?.status ?? result?.slip.status;
  const statusMeta = status ? STATUS_META[status] : null;

  return (
    <div>
      <PageHeader
        title="Slip Reader"
        eyebrow="OCR · Thai + English"
        subtitle="อัปโหลดภาพสลิปเพื่ออ่านข้อความ ระบบจะแยกผู้โอน ผู้รับ จำนวนเงิน วันเวลา ธนาคาร และเลขอ้างอิง จากนั้นจึงตรวจสอบกับแหล่งข้อมูลที่เชื่อถือได้"
        actions={
          <Badge className="border-amber/25 bg-amber/5 text-amber">
            OCR ไม่ใช่หลักฐานการโอนเงิน
          </Badge>
        }
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click();
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
              dragging
                ? 'border-violet bg-violet/10'
                : 'border-line bg-panel2/50 hover:border-violet/50 hover:bg-violet/5'
            }`}
          >
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-violet/30 bg-violet/10 text-violet-soft">
              <UploadCloud className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-ink">ลากไฟล์สลิปมาวาง หรือแตะเพื่อเลือกไฟล์</p>
            <p className="mt-1 text-xs text-muted">รองรับ JPG, JPEG, PNG, WebP · ไม่เกิน {MAX_MB} MB</p>
            <p className="mt-2 font-mono text-[10px] text-faint">mobile camera supported</p>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPTED.join(',')}
              className="hidden"
              onChange={(event) => pickFile(event.target.files?.[0] ?? undefined)}
            />
          </div>

          {error ? <div className="mt-4"><ErrorState message={error} /></div> : null}

          {file && previewUrl ? (
            <div className="mt-4">
              <div className="relative overflow-hidden rounded-xl border border-line bg-black/40">
                <img
                  src={previewUrl}
                  alt="ตัวอย่างสลิปที่เลือก"
                  className="max-h-[360px] w-full object-contain"
                />
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    setResult(null);
                    setVerification(null);
                  }}
                  className="absolute right-2 top-2 rounded-lg border border-line bg-void/80 p-1.5 text-muted backdrop-blur transition hover:text-rose"
                  aria-label="ลบไฟล์"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-muted">
                <span className="flex min-w-0 items-center gap-1.5">
                  <FileImage className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{file.name}</span>
                </span>
                <span className="font-mono">{(file.size / 1024).toFixed(0)} KB</span>
              </div>
            </div>
          ) : null}

          <div className="mt-5 space-y-3">
            <Field label="บัญชีรับเงินสำหรับตรวจสอบ" hint="ใช้ตรวจสอบบัญชีปลายทางกับผู้ให้บริการ">
              <Select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                <option value="">— ไม่ระบุ —</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.label} · {account.bankCode} {account.accountNumberMasked}
                    {account.isPrimary ? ' (หลัก)' : ''}
                  </option>
                ))}
              </Select>
            </Field>

            <Button
              onClick={readSlip}
              disabled={!file}
              loading={uploading}
              icon={<ScanLine className="h-4 w-4" />}
              className="w-full"
            >
              อ่านข้อความด้วย OCR
            </Button>
            {uploading ? (
              <p className="text-center font-mono text-[10px] text-faint vx-pulse">
                กำลังประมวลผลภาพ… ครั้งแรกอาจใช้เวลาหลายวินาที
              </p>
            ) : null}
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          {!result ? (
            <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-panel2 text-faint">
                <ImageUp className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-ink">ยังไม่มีผลการอ่าน</p>
              <p className="max-w-sm text-xs leading-relaxed text-muted">
                เลือกภาพสลิปและกด “อ่านข้อความด้วย OCR” ระบบจะแสดงข้อความที่อ่านได้ให้ตรวจสอบ
                ก่อนดำเนินการยืนยัน
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">ผลการอ่าน</h2>
                <div className="flex items-center gap-2">
                  <Badge
                    className={
                      result.ocr.success
                        ? 'border-mint/30 bg-mint/10 text-mint'
                        : 'border-rose/30 bg-rose/10 text-rose'
                    }
                    dot={result.ocr.success ? 'bg-mint' : 'bg-rose'}
                  >
                    OCR {result.ocr.success ? 'SUCCESS' : 'FAILED'}
                  </Badge>
                  {statusMeta ? <Badge className={statusMeta.className}>{statusMeta.label}</Badge> : null}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg border border-line bg-panel2/60 p-2.5">
                  <p className="text-faint">ความแม่นยำ OCR</p>
                  <p className="font-mono text-sm text-ink">
                    {result.ocr.confidence !== null ? `${result.ocr.confidence}%` : '—'}
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-panel2/60 p-2.5">
                  <p className="text-faint">เวลา / variant</p>
                  <p className="font-mono text-sm text-ink">
                    {result.ocr.durationMs ? `${(result.ocr.durationMs / 1000).toFixed(1)}s` : '—'}
                    {result.ocr.variant ? ` · ${result.ocr.variant}` : ''}
                  </p>
                </div>
              </div>

              {!result.ocr.success ? (
                <Notice tone="danger" title="อ่านข้อความไม่สำเร็จ">
                  {result.ocr.error ?? 'ภาพอาจเบลอหรือเป็นสลิปที่ไม่มีข้อความเพียงพอ'}
                </Notice>
              ) : null}

              <div>
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  ข้อมูลที่อ่านได้ (ต้องตรวจสอบ)
                </h3>
                <DataRow label="ธนาคาร" value={result.parsed?.bankName ?? '—'} />
                <DataRow label="ผู้โอน" value={result.parsed?.senderName ?? '—'} />
                <DataRow label="บัญชีผู้โอน" value={result.parsed?.senderAccount ?? '—'} />
                <DataRow label="ผู้รับ" value={result.parsed?.receiverName ?? '—'} />
                <DataRow label="บัญชีผู้รับ" value={result.parsed?.receiverAccount ?? '—'} />
                <DataRow
                  label="จำนวนเงิน"
                  value={formatMoney(result.parsed?.amount, result.parsed?.currency ?? 'THB')}
                />
                <DataRow
                  label="วันเวลาทำรายการ"
                  value={formatDateTime(result.parsed?.transferAt ?? null)}
                />
                <DataRow
                  label="เลขอ้างอิง"
                  value={
                    <span className="break-all font-mono">{result.parsed?.reference ?? '—'}</span>
                  }
                />
              </div>

              {result.warnings.length > 0 ? (
                <div className="rounded-xl border border-amber/25 bg-amber/5 p-3">
                  <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-amber">
                    <AlertTriangle className="h-3.5 w-3.5" /> ข้อควรระวังจากการอ่าน
                  </p>
                  <ul className="list-inside list-disc space-y-0.5 text-[11px] text-amber/80">
                    {result.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {verification ? (
                <div className="rounded-xl border border-line bg-panel2/50 p-3">
                  <div className="mb-1 flex items-center gap-2">
                    {verification.status === 'VERIFIED' ? (
                      <CheckCircle2 className="h-4 w-4 text-mint" />
                    ) : verification.status === 'REJECTED' || verification.status === 'OCR_FAILED' ? (
                      <XCircle className="h-4 w-4 text-rose" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber" />
                    )}
                    <p className="text-xs font-semibold text-ink">
                      ผลตรวจสอบ: {verification.status}
                    </p>
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted">{verification.reason}</p>
                </div>
              ) : null}

              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  onClick={verify}
                  loading={uploading}
                  variant="success"
                  icon={<ShieldCheck className="h-4 w-4" />}
                  className="flex-1"
                >
                  ตรวจสอบกับผู้ให้บริการ
                </Button>
              </div>

              {result.ocr.text ? (
                <details className="rounded-xl border border-line bg-void/40 p-3">
                  <summary className="cursor-pointer text-[11px] font-semibold text-muted">
                    ข้อความดิบจาก OCR
                  </summary>
                  <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-muted">
                    {result.ocr.text}
                  </pre>
                </details>
              ) : null}

              <p className="text-[10px] leading-relaxed text-faint">{result.disclaimer}</p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

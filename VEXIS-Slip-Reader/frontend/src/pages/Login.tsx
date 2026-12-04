import { useState, type FormEvent } from 'react';
import { Lock, Mail, ScanLine, ShieldCheck, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../lib/api';
import { Button, Field, Input } from '../components/ui';

export default function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await login(email.trim(), password);
      toast.success('เข้าสู่ระบบสำเร็จ');
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'เข้าสู่ระบบไม่สำเร็จ';
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute inset-0 opacity-40">
        <div className="absolute -left-32 top-10 h-72 w-72 rounded-full bg-violet/30 blur-[120px]" />
        <div className="absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-cyan/20 blur-[130px]" />
      </div>

      <div className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-3xl border border-line bg-panel/80 shadow-2xl backdrop-blur lg:grid-cols-2">
        <div className="relative hidden flex-col justify-between border-r border-line bg-gradient-to-br from-[#0d1030] via-[#0a0c1b] to-[#071322] p-10 lg:flex">
          <div className="vexis-grid-bg absolute inset-0 opacity-30" />
          <div className="relative">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet via-indigo-500 to-cyan shadow-lg shadow-violet/40">
                <span className="font-mono text-xl font-bold text-white">V</span>
              </div>
              <div>
                <p className="font-mono text-lg font-bold tracking-[0.3em] text-ink">VEXIS</p>
                <p className="text-[11px] uppercase tracking-[0.2em] text-faint">
                  Slip Verification Engine
                </p>
              </div>
            </div>

            <h1 className="mt-12 text-3xl font-semibold leading-snug text-ink">
              ตรวจสอบสลิปธนาคาร
              <br />
              อย่างมีหลักฐาน
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted">
              อ่านข้อความด้วย OCR ภาษาไทยและอังกฤษ ตรวจสอบกับผู้ให้บริการที่ได้รับอนุญาต
              ป้องกันสลิปซ้ำด้วยเลขอ้างอิงธุรกรรมจริง และอ่าน Statement ได้ในระบบเดียว
            </p>

            <div className="mt-9 space-y-4">
              {[
                { icon: ScanLine, title: 'OCR ไทย + อังกฤษ', text: 'แยกผู้โอน ผู้รับ จำนวนเงิน เวลา และเลขอ้างอิง' },
                { icon: ShieldCheck, title: 'ยืนยันจากแหล่งที่เชื่อถือได้', text: 'ไม่ยืนยันจากข้อความในภาพเพียงอย่างเดียว' },
                { icon: Zap, title: 'กันสลิปซ้ำระดับฐานข้อมูล', text: 'Unique constraint + transaction ต่อธุรกรรม' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl border border-violet/30 bg-violet/10 text-violet-soft">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-ink">{item.title}</p>
                      <p className="text-xs text-muted">{item.text}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="relative mt-10 font-mono text-[11px] text-faint">
            newgamer · Copyright (c) 2026 Newgamer
          </p>
        </div>

        <div className="p-7 sm:p-10">
          <div className="mb-8 lg:hidden">
            <p className="font-mono text-lg font-bold tracking-[0.3em] text-ink">VEXIS</p>
            <p className="text-[11px] uppercase tracking-[0.2em] text-faint">Slip Verification Engine</p>
          </div>

          <h2 className="text-xl font-semibold text-ink">เข้าสู่ระบบผู้ดูแล</h2>
          <p className="mt-1 text-xs text-muted">
            ใช้บัญชีที่สร้างด้วยคำสั่ง <code className="font-mono text-violet-soft">npm run seed:admin</code>
          </p>

          <form onSubmit={onSubmit} className="mt-7 space-y-4">
            <Field label="อีเมล">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
                <Input
                  type="email"
                  required
                  autoComplete="username"
                  placeholder="admin@your-domain.com"
                  className="pl-9"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </Field>

            <Field label="รหัสผ่าน">
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
                <Input
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="••••••••••"
                  className="pl-9"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </Field>

            {error ? (
              <p className="rounded-lg border border-rose/30 bg-rose/5 px-3 py-2 text-xs text-rose">
                {error}
              </p>
            ) : null}

            <Button type="submit" loading={loading} className="w-full">
              เข้าสู่ระบบ
            </Button>
          </form>

          <div className="mt-8 rounded-xl border border-line bg-panel2/60 p-3.5 text-[11px] leading-relaxed text-muted">
            <span className="font-semibold text-ink">หมายเหตุด้านความปลอดภัย</span>
            <br />
            ระบบเก็บเฉพาะ hash ของ API Token และไม่บันทึกรหัสผ่านแบบ plain text
            การยืนยันสลิปจะเกิดเฉพาะเมื่อมีข้อมูลจากผู้ให้บริการที่เชื่อถือได้เท่านั้น
          </div>
        </div>
      </div>
    </div>
  );
}

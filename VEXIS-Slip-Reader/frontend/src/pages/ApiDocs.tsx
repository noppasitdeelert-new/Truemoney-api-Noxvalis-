import { ExternalLink, FileJson2, BookOpen } from 'lucide-react';
import { Button, Card, PageHeader } from '../components/ui';

export default function ApiDocsPage() {
  return (
    <div>
      <PageHeader
        title="API Documentation"
        eyebrow="OpenAPI 3.0"
        subtitle="เอกสาร API แบบ Swagger UI พร้อมสคีมาและตัวอย่างการเรียกใช้งานทุก Endpoint"
        actions={
          <>
            <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer">
              <Button variant="secondary" icon={<FileJson2 className="h-4 w-4" />}>
                OpenAPI JSON
              </Button>
            </a>
            <a href="/api/docs" target="_blank" rel="noreferrer">
              <Button icon={<ExternalLink className="h-4 w-4" />}>เปิดในแท็บใหม่</Button>
            </a>
          </>
        }
      />

      <Card className="mb-4 p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan/30 bg-cyan/10 text-cyan">
            <BookOpen className="h-4 w-4" />
          </div>
          <div className="text-xs leading-relaxed text-muted">
            <p className="font-semibold text-ink">การยืนยันตัวตน</p>
            <p className="mt-1">
              ใช้ <code className="font-mono text-violet-soft">Authorization: Bearer &lt;JWT หรือ API Token&gt;</code>{' '}
              — API Token ต้องมี scope ที่ตรงกับ endpoint เช่น{' '}
              <code className="font-mono">slips:read</code>,{' '}
              <code className="font-mono">slips:verify</code>,{' '}
              <code className="font-mono">statements:read</code>
            </p>
            <p className="mt-2 text-[11px] text-amber">
              หมายเหตุ: เอกสารนี้เป็น UI ฝังจากเซิร์ฟเวอร์เดียวกัน หากเปิดผ่าน reverse proxy
              จะใช้งานได้ทันที
            </p>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <iframe
          title="VEXIS API Documentation"
          src="/api/docs"
          className="h-[72dvh] w-full border-0 bg-white"
        />
      </Card>
    </div>
  );
}

# VEXIS Slip Verification Engine

ระบบอ่านและตรวจสอบสลิปธนาคาร + อ่าน Statement + จัดการ API Token แบบครบชุด
Frontend React · Backend Node.js/TypeScript · PostgreSQL · OCR ไทย/อังกฤษ · Docker

> **เจ้าของระบบ:** newgamer
> **Copyright (c) 2026 Newgamer** · สัญญาอนุญาต MIT (ดู [LICENSE](./LICENSE))

---

## ⚠️ ขอบเขตความจริงของระบบ (อ่านก่อนใช้งาน)

1. **OCR อ่านข้อความเท่านั้น** ข้อความจากรูปภาพไม่ถือเป็นหลักฐานการโอนเงิน
2. ระบบจะคืน `VERIFIED` **เฉพาะเมื่อได้รับข้อมูลธุรกรรมจากผู้ให้บริการ (Provider) ที่เชื่อมต่อและเชื่อถือได้**
   ถ้ายังไม่ได้ตั้งค่า Provider ผลจะเป็น `UNVERIFIED` หรือ `PENDING` — ไม่ใช่ VERIFIED
3. Statement ที่อัปโหลดเป็นข้อมูลที่ผู้ใช้นำเข้า ระบบไม่รับรองความถูกต้องของเอกสารต้นฉบับ
4. การเชื่อมต่อธนาคารจริงต้องมีสิทธิ์/สัญญากับธนาคารหรือผู้ให้บริการนั้น ๆ
   ระบบนี้ไม่ scrape เว็บธนาคาร และไม่มีข้อมูลธุรกรรมจริงในตัว

---

## ฟีเจอร์

| ระบบ | รายละเอียด |
| --- | --- |
| **Slip Reader** | อัปโหลด/ลากไฟล์ JPG, JPEG, PNG, WebP · preview · OCR ไทย+อังกฤษ (tesseract.js) · แยกผู้โอน ผู้รับ จำนวนเงิน วันเวลา ธนาคาร เลขอ้างอิง · แสดงความแม่นยำและคำเตือน · บันทึกประวัติ |
| **Slip Verification** | แยกจาก OCR โดยสิ้นเชิง · Provider Adapter (HTTP + HMAC) · ตรวจเลขอ้างอิง/บัญชี/จำนวนเงิน/เวลา · สถานะ VERIFIED, DUPLICATE, WRONG_ACCOUNT, PENDING, REJECTED, OCR_FAILED, UNVERIFIED · Verification Log ทุกครั้ง |
| **Anti-duplicate** | dedupe ด้วย transaction id จาก Provider · unique constraint + Serializable transaction · จำนวนเงินเท่ากันแต่คนละธุรกรรม/คนละวันไม่ถือว่าซ้ำ |
| **Statement Reader** | PDF / CSV / XLSX · วันที่ เวลา รายละเอียด เงินเข้า เงินออก ยอดคงเหลือ · ตรวจรูปแบบและแจ้งแถวที่อ่านไม่ได้ · จัดกลุ่มรายวัน/รายเดือน · สรุปยอด · ค้นหา/กรอง · ตั้งค่าสถานะรายการที่อาจซ้ำ · export CSV/Excel · กราฟรายรับ-รายจ่าย |
| **API Management** | สร้าง Token (แสดงเต็มครั้งเดียว) · scopes · วันหมดอายุ · เปิด/ปิด/เพิกถอน · rate limit ต่อนาที · วันสร้าง/ใช้งานล่าสุด · Request Logs · เก็บเฉพาะ SHA-256 hash |
| **Receiving Accounts** | เพิ่ม/แก้ไขบัญชี · ชื่อบัญชี · เจ้าของ · เลขบัญชี · PromptPay · บัญชีหลัก · เปิด/ปิด · ตรวจสอบบัญชีกับ Provider |
| **Dashboard** | จำนวนสลิปแยกตามสถานะ · Statement และยอดเข้า/ออก · กราฟรายวัน/รายเดือน · API usage · ค้นหา/กรอง · จัดการผู้ใช้และสิทธิ์ |
| **Security** | JWT + API Token hash · rate limit 2 ชั้น · Zod validation · magic-byte upload validation · Prisma (กัน SQL injection) · path-traversal guard · audit log · HMAC webhook · Helmet + CORS |

UI: **Dark Cyber Premium** (ดำ/น้ำเงิน/ม่วง) · Responsive มือถือ/แท็บเล็ต/เดสก์ท็อป ·
Loading / Empty / Error state · Toast notification

---

## เทคโนโลยี

- **Backend:** Node.js 20+, TypeScript, Express 4, Prisma 6, Zod, JWT (jsonwebtoken), bcryptjs
- **OCR:** tesseract.js (`tha+eng`) + sharp (pre-processing: rotate/grayscale/normalize/upscale)
- **Statement:** papaparse (CSV), exceljs (XLSX read/write), pdf-parse (PDF text)
- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS 4, Recharts, lucide-react
- **Database:** PostgreSQL 16
- **Docs:** OpenAPI 3.0 + Swagger UI (`/api/docs`)
- **Deploy:** Docker + Docker Compose + nginx

---

## โครงสร้างโปรเจกต์

```
VEXIS-Slip-Reader/
├── backend/
│   ├── src/
│   │   ├── config/env.ts              # Zod-validated environment
│   │   ├── lib/                       # prisma, auth, security, errors, http, logger
│   │   ├── middleware/                # auth/scope, rate limit, upload, logging, errors
│   │   ├── routes/                    # auth, slips, statements, accounts, tokens,
│   │   │                              # transactions, dashboard, users, audit, webhooks, health
│   │   ├── services/
│   │   │   ├── ocr/engine.ts          # tesseract.js + image preprocessing
│   │   │   ├── slip/parse.ts          # Thai/English slip parsing
│   │   │   ├── statement/             # csv.ts, pdf.ts, normalize.ts, export.ts, index.ts
│   │   │   └── verification/          # providers.ts, engine.ts
│   │   ├── docs/openapi.ts            # OpenAPI document
│   │   ├── scripts/seedAdmin.ts       # create/update admin
│   │   ├── app.ts
│   │   └── index.ts
│   ├── scripts/fetch-ocr-data.mjs
│   ├── tests/                         # parser + verification tests
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── pages/                     # Overview, SlipReader, SlipVerification,
│   │   │                              # StatementReader, Transactions, ReceivingAccounts,
│   │   │                              # ApiManagement, ApiDocs, Settings, Login
│   │   ├── components/                # Layout, ui design system
│   │   ├── context/                   # Auth, Toast
│   │   └── lib/                       # api client, types, formatting
│   └── Dockerfile
├── database/
│   ├── schema.prisma                  # 11 models + enums
│   ├── migrations/20260101000000_init/migration.sql
│   └── README.md
├── docs/                              # INSTALL, API, PROVIDER, SECURITY, DEPLOYMENT, ARCHITECTURE
├── deploy/nginx.conf
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## เริ่มใช้งานเร็ว (Docker)

```bash
cd VEXIS-Slip-Reader
cp .env.example .env

# ตั้งค่าอย่างน้อย 3 อย่าง: POSTGRES_PASSWORD, JWT_SECRET, ADMIN_PASSWORD
# สร้าง secret: openssl rand -base64 48
nano .env

docker compose up -d --build
docker compose ps
curl -s http://localhost:8080/api/v1/health

# สร้างบัญชีผู้ดูแลระบบ
docker compose exec backend npx tsx src/scripts/seedAdmin.ts
```

- เว็บ: **http://localhost:8080**
- Swagger: **http://localhost:8080/api/docs**
- เข้าสู่ระบบด้วย `ADMIN_EMAIL` / `ADMIN_PASSWORD`

> ครั้งแรกที่อ่านสลิป container จะใช้ traineddata ที่ดาวน์โหลดไว้ใน build
> (`backend/scripts/fetch-ocr-data.mjs`) หากดาวน์โหลดไม่ได้จะ fallback ไป CDN อัตโนมัติ

### หยุด / ลบ

```bash
docker compose down      # หยุด แต่ข้อมูลยังอยู่
# ห้ามใช้ down -v เพราะจะลบฐานข้อมูลและไฟล์อัปโหลด
```

---

## รันสำหรับพัฒนา (ไม่ใช้ Docker)

```bash
# 1) PostgreSQL
createdb vexis

# 2) Backend
cd backend
npm install
cp ../.env.example .env       # แก้ DATABASE_URL ให้ชี้ localhost
npm run db:generate
npm run db:migrate
npm run seed:admin
npm run dev                    # http://localhost:4000

# 3) Frontend
cd ../frontend
npm install
npm run dev                    # http://localhost:5173
```

รายละเอียดทั้งหมด (เงื่อนไข, การแก้ปัญหา, ตัวแปร env) → [docs/INSTALL.md](./docs/INSTALL.md)

---

## สร้าง Admin Account

```bash
# backend / local
ADMIN_EMAIL=owner@example.com ADMIN_PASSWORD='StrongPassw0rd!' npm run seed:admin

# docker
docker compose exec backend npx tsx src/scripts/seedAdmin.ts
```

สคริปต์เป็น idempotent — ถ้ามีอีเมลอยู่แล้วจะอัปเดตรหัสผ่านและ role เป็น ADMIN โดยไม่ลบข้อมูล

## สร้าง API Token

UI: **API Management → สร้าง Token → เลือก scopes → คัดลอกทันที**

```bash
curl -X POST http://localhost:4000/api/v1/tokens \
  -H "Authorization: Bearer $ADMIN_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "POS integration",
    "scopes": ["slips:read", "slips:verify", "slips:history"],
    "rateLimitPerMin": 120,
    "expiresInDays": 365
  }'
```

Response จะมี `plainTextToken` **เพียงครั้งเดียว** ระบบเก็บเฉพาะ SHA-256 hash

### Scopes

`slips:read`, `slips:verify`, `slips:history`, `statements:read`, `statements:history`,
`accounts:read`, `accounts:write`, `transactions:read`, `dashboard:read`,
`tokens:read`, `tokens:write`, `*`

### ตัวอย่างการเรียก

```bash
# อ่านสลิป
curl -X POST http://localhost:4000/api/v1/slips/read \
  -H "Authorization: Bearer vex_xxx" \
  -F "file=@slip.png"

# ตรวจสอบ (ต้องมี Provider)
curl -X POST http://localhost:4000/api/v1/slips/verify \
  -H "Authorization: Bearer vex_xxx" \
  -H "Content-Type: application/json" \
  -d '{"slipId":"<uuid>","reference":"2026120300123456789"}'

# ประวัติสลิป
curl "http://localhost:4000/api/v1/slips/history?status=VERIFIED&page=1&pageSize=20" \
  -H "Authorization: Bearer vex_xxx"

# Statement
curl -X POST http://localhost:4000/api/v1/statements/read \
  -H "Authorization: Bearer vex_xxx" -F "file=@statement.pdf"

# export
curl -L "http://localhost:4000/api/v1/statements/<id>/export?format=xlsx" \
  -H "Authorization: Bearer vex_xxx" -o statement.xlsx
```

ตัวอย่าง request/response ครบทุก endpoint → [docs/API.md](./docs/API.md)

---

## Endpoints หลัก

```
POST   /api/v1/slips/read
POST   /api/v1/slips/verify
GET    /api/v1/slips/:id
GET    /api/v1/slips/history
POST   /api/v1/statements/read
GET    /api/v1/statements/:id
GET    /api/v1/statements/history
GET    /api/v1/statements/:id/export?format=csv|xlsx
GET    /api/v1/accounts
POST   /api/v1/accounts
GET    /api/v1/tokens
POST   /api/v1/tokens
DELETE /api/v1/tokens/:id
GET    /api/v1/health
```

เพิ่มเติม: `/auth/login`, `/auth/me`, `/transactions`, `/dashboard/summary`, `/dashboard/charts`,
`/users`, `/audit-logs`, `/webhooks/:provider`, `/system/info`

---

## สถานะการตรวจสอบ

| สถานะ | ความหมาย |
| --- | --- |
| `VERIFIED` | ข้อมูลจาก Provider ตรงกับสลิปทั้งจำนวนเงิน บัญชีปลายทาง และเวลา |
| `DUPLICATE` | transaction id นี้ถูกใช้ตรวจสอบสลิปอื่นไปแล้ว |
| `WRONG_ACCOUNT` | บัญชีปลายทางไม่ตรงกับบัญชีรับเงินที่กำหนด |
| `PENDING` | ยังไม่พบ/ยังไม่ได้รับผลจาก Provider (รอตรวจซ้ำ) |
| `REJECTED` | Provider ระบุว่าล้มเหลว จำนวนเงินหรือเวลาไม่ตรง |
| `OCR_FAILED` | อ่านข้อความจากภาพไม่สำเร็จ |
| `UNVERIFIED` | ไม่มีเลขอ้างอิง หรือยังไม่ได้ตั้งค่า Provider |

### การกันสลิปซ้ำ

- ใช้ `(provider, providerTransactionId)` เป็น unique key ของธุรกรรม
- `slips.transactionId` เป็น unique → 1 ธุรกรรมผูกได้ 1 สลิป
- ตรวจภายใน `$transaction` ระดับ `Serializable` + retry เมื่อเกิด write conflict
- **ไม่ใช้จำนวนเงินเป็นตัวตัดสิน** — จำนวนเงินเท่ากันคนละวัน/คนละธุรกรรม = ไม่ซ้ำ
- สลิปที่ซ้ำจะเก็บ `duplicateOfId` ชี้ไปยังสลิปต้นฉบับ

---

## Provider (การยืนยันกับแหล่งที่เชื่อถือได้)

```env
PROVIDER_MODE=http
PROVIDER_BASE_URL=https://provider.example.com/api
PROVIDER_API_KEY=...
PROVIDER_HMAC_SECRET=...
PROVIDER_WEBHOOK_SECRET=...
```

ระบบส่ง HMAC-SHA256 signature ทุก request และตรวจ signature ของ webhook ขาเข้า
สัญญา API ฉบับเต็ม + วิธีเขียน adapter ใหม่ → [docs/PROVIDER.md](./docs/PROVIDER.md)

---

## ความปลอดภัย

- Token: `vex_` + 32 random bytes, เก็บ SHA-256 hash, แสดง plain text ครั้งเดียว
- bcrypt cost 12 สำหรับรหัสผ่าน, JWT มี issuer/audience/expiry
- Rate limit ต่อ IP และต่อ Token (พร้อม headers), login limiter แยก
- อัปโหลด: ตรวจ magic bytes (ไม่เชื่อนามสกุล), จำกัดขนาด, บันทึกด้วย UUID, ป้องกัน path traversal
- Prisma parameterized queries; raw SQL ใช้ binding
- Audit log + API request log; เปิด Swagger เฉพาะเส้นทาง docs
- คำแนะนำ production (HTTPS, TRUST_PROXY, secret rotation) → [docs/SECURITY.md](./docs/SECURITY.md)

---

## ฐานข้อมูลและความคงอยู่ของข้อมูล

- Schema 11 ตาราง: `users`, `api_tokens`, `receiving_accounts`, `slips`, `transactions`,
  `statements`, `statement_entries`, `verification_logs`, `api_request_logs`, `audit_logs`,
  `webhook_events`
- ใช้ `prisma migrate deploy` (ไม่ reset) ทั้งใน container และคำสั่ง manual
- ข้อมูลอยู่ใน Docker volumes `vexis_pgdata` / `vexis_uploads`
- Backup/restore → [database/README.md](./database/README.md)

---

## การทดสอบ

```bash
cd backend
npm test            # ต้องมี DATABASE_URL ที่ migrate แล้ว (verification tests ใช้ DB จริง)
```

ครอบคลุม: การแยกข้อมูลสลิปไทย/อังกฤษ, การปฏิเสธวันที่ผิดรูปแบบ, การอ่าน Statement CSV/XLSX,
การ export CSV, และ **Verification Engine** (VERIFIED / DUPLICATE / WRONG_ACCOUNT / REJECTED /
PENDING / UNVERIFIED / concurrency)

Frontend / Backend build check

```bash
cd backend && npm run typecheck
cd frontend && npm run build
```

---

## เปิดเว็บ 24/7

ระบบนี้ต้องรันบนคอนเทนเนอร์/เซิร์ฟเวอร์ที่ทำงานตลอดเวลา (ไม่สามารถใช้ hosting แบบ static ได้)
มี 2 ทางที่เตรียมไว้ให้แล้ว

1. **Render (always-on, เร็วที่สุด)** — ใช้ [`render.yaml`](./render.yaml) สร้าง Blueprint
   (starter ~$7 + Postgres ~$6/เดือน) ขั้นตอนละเอียด → [docs/DEPLOY_RENDER.md](./docs/DEPLOY_RENDER.md)
   *backend image เดียวเสิร์ฟทั้ง API และหน้าเว็บ (`SERVE_FRONTEND_DIR`) จึงไม่ต้องตั้ง CORS*
2. **VPS + Docker Compose** — คุมต้นทุนเอง ใช้ Caddy/Nginx ทำ HTTPS, backup อัตโนมัติ,
   checklist ก่อน go-live → [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)

---

## เอกสารเพิ่มเติม

| ไฟล์ | เนื้อหา |
| --- | --- |
| [docs/INSTALL.md](./docs/INSTALL.md) | ติดตั้งทีละขั้นตอน (Docker / local), สร้าง admin, token, แก้ปัญหา |
| [docs/API.md](./docs/API.md) | Endpoint ทั้งหมด + ตัวอย่าง request/response |
| [docs/PROVIDER.md](./docs/PROVIDER.md) | สัญญา Provider Adapter, Webhook, กติกาสถานะ |
| [docs/SECURITY.md](./docs/SECURITY.md) | มาตรการความปลอดภัยและสิ่งที่ต้องทำเพิ่ม |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Deploy VPS 24/7, HTTPS, backup, อัปเดต |
| [docs/DEPLOY_RENDER.md](./docs/DEPLOY_RENDER.md) | เปิดเว็บ 24/7 บน Render ด้วย Blueprint (always-on) |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | สถาปัตยกรรมและลำดับการทำงาน |
| [database/README.md](./database/README.md) | ตาราง, migration, backup |

---

## UI

เมนู: Overview · Slip Reader · Slip Verification · Statement Reader · Transactions ·
Receiving Accounts · API Management · API Documentation · Settings

ธีม Dark Cyber Premium (ดำ/น้ำเงิน/ม่วง) รองรับมือถือ แท็บเล็ต และเดสก์ท็อป
พร้อม loading / empty / error state และ toast notification

---

Copyright (c) 2026 **Newgamer** — เจ้าของระบบ: **newgamer**

# คู่มือติดตั้ง VEXIS Slip Verification Engine

มี 2 วิธี: **Docker Compose (แนะนำ)** และ **รันบนเครื่องโดยตรง (development)**

---

## 1. ติดตั้งด้วย Docker Compose (แนะนำสำหรับ production)

### สิ่งที่ต้องมี

- Docker Engine 24+ และ Docker Compose v2
- RAM อย่างน้อย 2 GB (OCR ใช้หน่วยความจำช่วงประมวลผล)
- พอร์ต 8080 (หน้าเว็บ) และ 5432 (Postgres, ผูกกับ 127.0.0.1 เท่านั้น)

### ขั้นตอน

```bash
cd VEXIS-Slip-Reader

# 1) สร้างไฟล์ environment
cp .env.example .env

# 2) แก้ค่าที่จำเป็น (ห้ามใช้ค่าตัวอย่างบน production)
#    - POSTGRES_PASSWORD
#    - JWT_SECRET            (>= 32 ตัวอักษร, แนะนำ: openssl rand -base64 48)
#    - ADMIN_EMAIL / ADMIN_PASSWORD
#    - API_PUBLIC_URL / FRONTEND_ORIGIN (โดเมนจริง)
nano .env

# 3) สร้างและเริ่มทุก service
docker compose up -d --build

# 4) ตรวจสอบสถานะ
docker compose ps
curl -s http://localhost:8080/api/v1/health

# 5) สร้างบัญชีผู้ดูแลระบบ (ครั้งแรกครั้งเดียว)
docker compose exec backend npx tsx src/scripts/seedAdmin.ts
```

เปิดเบราว์เซอร์ที่ `http://localhost:8080` แล้วเข้าสู่ระบบด้วย `ADMIN_EMAIL` / `ADMIN_PASSWORD`
Swagger UI อยู่ที่ `http://localhost:8080/api/docs`

> `seedAdmin` เป็น idempotent: ถ้าอีเมลมีอยู่แล้วจะอัปเดตรหัสผ่านและสิทธิ์เป็น ADMIN
> โดยไม่ลบข้อมูลอื่น

### คำสั่งที่ใช้บ่อย

```bash
docker compose logs -f backend        # ดู log API
docker compose logs -f frontend       # ดู log nginx
docker compose restart backend
docker compose down                   # หยุด (ข้อมูลยังอยู่)
docker compose up -d                  # เริ่มใหม่
```

**ห้ามใช้ `docker compose down -v`** เพราะจะลบ volume ฐานข้อมูลและไฟล์อัปโหลด

---

## 2. รันบนเครื่องโดยตรง (Development)

### สิ่งที่ต้องมี

- Node.js 20.11+ (แนะนำ 22 LTS)
- npm 10+
- PostgreSQL 14+

### ขั้นตอน

```bash
# --- Database ---
createdb vexis
# หรือใช้ Docker เฉพาะฐานข้อมูล:
# docker run -d --name vexis-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=vexis -p 5432:5432 postgres:16-alpine

# --- Backend ---
cd VEXIS-Slip-Reader/backend
npm install
cp ../.env.example .env
# แก้ DATABASE_URL ให้ชี้ localhost และตั้ง JWT_SECRET
npm run db:generate
npm run db:migrate
npm run seed:admin
npm run dev            # http://localhost:4000

# --- Frontend (อีก terminal) ---
cd VEXIS-Slip-Reader/frontend
npm install
npm run dev            # http://localhost:5173 (proxy /api -> :4000)
```

ครั้งแรกที่อ่านสลิป tesseract.js จะดาวน์โหลด `tha.traineddata` และ `eng.traineddata`
(ประมาณ 20 MB) ไปที่ `OCR_CACHE_DIR` — ถ้าเครื่องไม่ต่ออินเทอร์เน็ต ให้รัน

```bash
npm run fetch:ocr-data
export OCR_LANG_PATH=./ocr-data
```

---

## 3. สร้าง Admin Account

```bash
# ต้องมี ADMIN_EMAIL และ ADMIN_PASSWORD (>= 10 ตัวอักษร) ใน environment
npm run seed:admin                     # backend รันบนเครื่อง
docker compose exec backend npx tsx src/scripts/seedAdmin.ts   # Docker
```

สคริปต์จะสร้างผู้ใช้ role `ADMIN` หรืออัปเดตรหัสผ่านของอีเมลเดิม และบันทึก Audit Log

## 4. สร้าง API Token

1. เข้าเมนู **API Management**
2. กด **สร้าง Token**
3. ตั้งชื่อ เลือก scopes (เช่น `slips:read`, `slips:verify`), rate limit และจำนวนวันหมดอายุ
4. กดสร้างแล้ว **คัดลอก Token ทันที** — ระบบแสดงเต็มครั้งเดียวและเก็บเฉพาะ SHA-256 hash
5. ทดสอบ:

```bash
curl -s http://localhost:4000/api/v1/slips/history \
  -H "Authorization: Bearer vex_xxxxxxxxxxxxxxxx"
```

Token ที่ถูกปิด/เพิกถอน/หมดอายุจะถูกปฏิเสธด้วย HTTP 401 และถูกตัดสิทธิ์ภายใน 10 วินาที
(มี cache สั้น ๆ ในหน่วยความจำ)

---

## 5. การแก้ปัญหาเบื้องต้น

| อาการ | วิธีตรวจ |
| --- | --- |
| `health` ตอบ `database: unavailable` | `docker compose ps` / ตรวจ `DATABASE_URL` / รอ db healthy |
| OCR ช้ามากครั้งแรก | เป็นการดาวน์โหลด traineddata ครั้งแรกเท่านั้น ดู log `initialising OCR worker` |
| อัปโหลดแล้ว 415 | ไฟล์ไม่ใช่ JPG/PNG/WebP จริง (ตรวจ magic bytes ไม่ใช่แค่นามสกุล) |
| 401 ทันทีหลังล็อกอิน | `JWT_SECRET` เปลี่ยนระหว่างรัน — ล็อกอินใหม่ |
| สลิปได้ `UNVERIFIED` | ยังไม่ได้ตั้งค่า Provider (`PROVIDER_MODE=disabled`) ซึ่งเป็นพฤติกรรมที่ถูกต้อง |
| frontend เรียก API ไม่ได้ | ตรวจ proxy `/api` (dev: vite proxy, prod: `deploy/nginx.conf`) |

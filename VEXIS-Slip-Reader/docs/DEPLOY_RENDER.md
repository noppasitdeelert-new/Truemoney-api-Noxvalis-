# เปิดเว็บ 24/7 บน Render (always-on)

> ทำไมต้องมีเอกสารนี้: VEXIS เป็น Node.js + PostgreSQL + Tesseract OCR จึงต้องรันบนเครื่อง/คอนเทนเนอร์
> ที่ทำงานตลอดเวลา ไม่สามารถรันบน hosting แบบ static/Workers ได้
> Render เป็นตัวเลือกที่ตั้งค่าน้อยที่สุดและ **plan starter ไม่ sleep** (บริการฟรีจะ sleep และ Postgres ฟรีหมดอายุ 30 วัน)

## ค่าใช้จ่ายโดยประมาณ

| รายการ | plan | ราคา/เดือน |
| --- | --- | --- |
| Web service (Docker, always-on, disk 5 GB) | starter | ~$7 |
| PostgreSQL 16 (256 MB) | basic-256mb | ~$6 |
| **รวม** | | **~$13/เดือน** |

---

## ขั้นตอน (ครั้งเดียว ~10 นาที)

### 1. โค้ดอยู่บน GitHub แล้ว

branch ที่พร้อม deploy: **`vexis-deploy`** ของ repo
`noppasitdeelert-new/Truemoney-api-Noxvalis-` (public) — ไม่ต้อง push เอง

ถ้าย้ายไป repo อื่น ให้ push โฟลเดอร์ `VEXIS-Slip-Reader/` ขึ้นไปทั้งโฟลเดอร์
โดยคงโครงสร้างเดิม (`VEXIS-Slip-Reader/render.yaml`, `VEXIS-Slip-Reader/backend/Dockerfile`)

### 2. สร้าง Blueprint

1. เข้า <https://dashboard.render.com> → **New** → **Blueprint**
2. เลือก repository `Truemoney-api-Noxvalis-` และ branch **`vexis-deploy`**
3. ในช่อง **Blueprint Path** กรอก `VEXIS-Slip-Reader/render.yaml`
   (Render เว้นว่างแล้วมองหา `render.yaml` ที่ root ซึ่งเป็นของ bot — ต้องกรอกช่องนี้)
4. Render จะอ่าน `render.yaml` และแสดง:
   - `vexis-db` (PostgreSQL)
   - `vexis` (Docker web service + disk `vexis-uploads`)
5. กรอกค่าที่ระบบถาม:
   - **ADMIN_EMAIL** — อีเมลผู้ดูแล
   - **ADMIN_PASSWORD** — รหัสผ่าน ≥ 10 ตัวอักษร
6. กด **Apply** แล้วรอ build (ครั้งแรก 5–10 นาที เพราะ build ทั้ง frontend + backend และดาวน์โหลด traineddata)

### 3. สร้างบัญชีผู้ดูแล

เมื่อ service ขึ้นสถานะ **Live** แล้ว

1. เปิด service `vexis` → แท็บ **Shell**
2. รัน

```bash
npx tsx src/scripts/seedAdmin.ts
```

3. เปิด URL `https://<service-name>.onrender.com` แล้วล็อกอิน

> ถ้าไม่มี Shell (plan ต่ำกว่า starter) ให้รัน `seedAdmin` จากเครื่องตัวเองโดยชี้ `DATABASE_URL`
> ไปที่ External Database URL ของ Render (Dashboard → vexis-db → Connections)

### 4. ตรวจสอบหลัง deploy

```bash
curl -s https://<service-name>.onrender.com/api/v1/health
# {"success":true,"data":{"status":"ok","database":"ok",...}}
```

- หน้าเว็บ: `https://<service-name>.onrender.com`
- Swagger: `https://<service-name>.onrender.com/api/docs`
- API และเว็บใช้ origin เดียวกัน (backend เสิร์ฟ `frontend-dist` ผ่าน `SERVE_FRONTEND_DIR`)
  จึงไม่ต้องตั้ง CORS

### 5. ตั้งโดเมนของตัวเอง (ถ้าต้องการ)

Render → service `vexis` → **Settings → Custom Domains** → เพิ่มโดเมน แล้วตั้ง CNAME ตามที่ Render แจ้ง
Certificate ออกให้อัตโนมัติ

หลังผูกโดเมนแล้ว แนะนำให้ตั้ง env เพิ่ม

```
API_PUBLIC_URL=https://vexis.your-domain.com
FRONTEND_ORIGIN=https://vexis.your-domain.com
```

### 6. เปิด Provider จริง (เมื่อมีสิทธิ์เข้าถึงแล้ว)

Render → service → **Environment** เพิ่ม

```
PROVIDER_MODE=http
PROVIDER_BASE_URL=https://provider.example.com/api
PROVIDER_API_KEY=...
PROVIDER_HMAC_SECRET=...
PROVIDER_WEBHOOK_SECRET=...
```

แล้ว Save → Render จะ redeploy อัตโนมัติ (สลิปใหม่จะเริ่มได้สถานะ VERIFIED เมื่อมีข้อมูลจริง)

---

## สิ่งที่ต้องรู้

- **ข้อมูลถาวร:** PostgreSQL อยู่บน Render managed DB, ไฟล์อัปโหลดอยู่บน disk `vexis-uploads`
  (`/app/backend/uploads`) — คงอยู่ข้าม deploy; การลบ service จะลบ disk ด้วย
- **Migration:** container รัน `prisma migrate deploy` ทุกครั้งที่บูต (ไม่ reset ข้อมูล)
- **OCR:** traineddata ถูกดาวน์โหลดใส่ image ตอน build (`backend/scripts/fetch-ocr-data.mjs`)
  ถ้า build ไม่มีเน็ต ระบบจะ fallback ไปดาวน์โหลดจาก CDN ตอนใช้งานครั้งแรก
- **RAM:** OCR ใช้หน่วยความจำช่วงประมวลผล 512 MB อาจตึงถ้าอัปโหลดพร้อมกันหลายไฟล์
  แนะนำอัปเกรดเป็น 2 GB ($25) เมื่อใช้งานจริงจัง
- **Free plan ไม่เหมาะกับ 24/7:** service จะ sleep หลังไม่มีทราฟฟิก 15 นาที และ Postgres ฟรีหมดอายุใน 30 วัน
- **Backup:** ใช้ Render Postgres backup/PITR (plan เสียเงิน) และ export ข้อมูลเป็นระยะ

## ทางเลือกอื่น

| ทางเลือก | เหมาะกับ |
| --- | --- |
| VPS + Docker Compose | คุมต้นทุนได้ (~$5–10/เดือน) และคุมทุกอย่างเอง — ดู [DEPLOYMENT.md](./DEPLOYMENT.md) |
| Railway | ชอบจ่ายตามใช้จริง, มี Postgres ในโปรเจกต์เดียว |
| Fly.io | ต้องการ multi-region และคุมเครื่องเอง |

ไม่ว่าจะเลือกทางไหน ต้องมี **3 อย่างนี้**: คอนเทนเนอร์ที่รันตลอด, PostgreSQL ที่ persist, และ volume สำหรับ uploads

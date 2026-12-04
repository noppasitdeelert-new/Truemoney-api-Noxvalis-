# Security Notes — VEXIS

## สิ่งที่ระบบทำ

| หัวข้อ | การป้องกัน |
| --- | --- |
| API Token | สุ่ม 32 bytes (`vex_` + base64url), เก็บเฉพาะ SHA-256 hash, แสดง plain text ครั้งเดียว, มี prefix ไว้แสดงผล |
| Password | bcrypt (cost 12), ไม่บันทึกหรือ log รหัสผ่าน |
| JWT | HS256, `issuer`/`audience` ตรวจสอบ, อายุ 12h (ตั้งได้), secret ต้อง ≥ 32 ตัวอักษร |
| Role | VIEWER < ANALYST < ADMIN, ตรวจที่ middleware ทุก endpoint |
| API Token scope | ต้องมี scope ตรง เช่น `slips:read`, `slips:verify`; endpoint ผู้ใช้/audit บังคับ JWT session |
| Rate limit | ต่อ IP (global) และต่อ Token; login มี limiter แยก |
| Upload validation | ตรวจ MIME จาก **magic bytes** (`file-type`) + whitelist + ขนาดสูงสุด; ชื่อไฟล์เดิมไม่ถูกใช้เป็น path |
| Path traversal | ไฟล์บันทึกด้วย UUID และมี `resolveStoredPath()` ตรวจ prefix ของ `UPLOAD_DIR` |
| SQL injection | Prisma parameterized queries; raw SQL ใช้ `Prisma.sql` binding เท่านั้น |
| Webhook | HMAC-SHA256 บน raw body + timing-safe compare + idempotency |
| Audit | AuditLog ทุกการกระทำสำคัญ (login, อ่าน/ตรวจสลิป, จัดการบัญชี/token/user) |
| Headers | Helmet (CSP ใน production), CORS allowlist, ปิด `x-powered-by` |
| Logs | pino redact authorization/cookie/password/token |

## สิ่งที่ต้องทำเพิ่มบน production

1. **HTTPS เท่านั้น** — ใช้ reverse proxy (Caddy/Nginx + Let's Encrypt) หรือ Cloudflare
   แล้วตั้ง `API_PUBLIC_URL`/`FRONTEND_ORIGIN` เป็น `https://...`
2. ตั้ง `TRUST_PROXY=true` เมื่ออยู่หลัง proxy เพื่อให้ rate limit เห็น IP จริง
3. เปลี่ยน `JWT_SECRET`, `POSTGRES_PASSWORD`, `PROVIDER_*` ให้เป็นค่าสุ่มใหม่ ห้ามใช้ค่าตัวอย่าง
4. จำกัดพอร์ต 5432 ไม่ให้เปิดสู่อินเทอร์เน็ต (compose ผูกกับ 127.0.0.1 แล้ว)
5. Backup ฐานข้อมูลและ volume uploads ตามรอบ และทดสอบ restore
6. หมุน API Token และ Provider key เป็นระยะ; เพิกถอน token ที่ไม่ใช้
7. พิจารณา external store (Redis) สำหรับ rate limit หากรันหลาย replica
8. เปิด monitoring/alert บน `/api/v1/health` (503 = DB ใช้งานไม่ได้)

## ข้อจำกัดที่ต้องเข้าใจ

- **OCR ไม่ใช่หลักฐานการโอนเงิน** ข้อความจากภาพสามารถปลอมแปลงได้ ระบบจึงยืนยันได้เฉพาะ
  เมื่อมีข้อมูลจาก Provider ที่เชื่อถือได้
- Statement ที่อัปโหลดเป็นเอกสารที่ผู้ใช้นำเข้า ไม่มีการรับรองความถูกต้อง
- ระบบไม่เก็บข้อมูลบัตรหรือรหัสผ่านธนาคารใด ๆ
- การเชื่อมต่อธนาคารจริงต้องได้รับอนุญาตจากธนาคาร/ผู้ให้บริการ และต้องปฏิบัติตาม PDPA
  รวมถึงข้อกำหนดการเก็บรักษาข้อมูลส่วนบุคคล
- Rate limit ในหน่วยความจำจะรีเซ็ตเมื่อรีสตาร์ท และไม่แชร์ระหว่าง instance

## การรายงานช่องโหว่

หากพบปัญหาความปลอดภัย กรุณาแจ้งเจ้าของระบบ (newgamer) โดยตรง ไม่เปิดเป็น public issue

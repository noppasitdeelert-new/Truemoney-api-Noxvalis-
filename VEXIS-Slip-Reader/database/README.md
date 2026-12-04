# VEXIS Database

PostgreSQL + Prisma Schema อยู่ที่ [`schema.prisma`](./schema.prisma) และ migration อยู่ที่
[`migrations/`](./migrations)

## ตารางทั้งหมด

| Model | หน้าที่ |
| --- | --- |
| `User` | ผู้ใช้งานและสิทธิ์ (ADMIN / ANALYST / VIEWER) |
| `ApiToken` | API Token (เก็บเฉพาะ SHA-256 hash), scopes, rate limit, expiry |
| `ReceivingAccount` | บัญชีรับเงินที่ใช้ตรวจสอบบัญชีปลายทาง |
| `Slip` | ผลการอ่านสลิป + สถานะตรวจสอบ |
| `Transaction` | ธุรกรรมจากผู้ให้บริการ (unique ต่อ provider + transaction id) |
| `Statement` | ไฟล์ Statement ที่นำเข้าและยอดสรุป |
| `StatementEntry` | รายการเดินบัญชีแต่ละแถว |
| `VerificationLog` | ประวัติการตรวจสอบทุกครั้งพร้อมเหตุผล |
| `ApiRequestLog` | log การเรียก API (สำหรับหน้า API Management) |
| `AuditLog` | audit trail ของการกระทำสำคัญ |
| `WebhookEvent` | event จาก provider (idempotent ต่อ provider + eventId) |

## Migration

```bash
# ในโฟลเดอร์ backend
npm run db:generate      # prisma generate
npm run db:migrate       # prisma migrate deploy (ไม่ลบข้อมูล)
npm run db:status        # ดูสถานะ migration
```

Docker image ของ backend จะรัน `prisma migrate deploy` อัตโนมัติตอนเริ่ม container

## กติกาสำคัญ

- **ห้ามใช้ `prisma migrate reset`** บนฐานข้อมูลจริง เพราะจะลบข้อมูลทั้งหมด
- การอัปเดตเวอร์ชันให้สร้าง migration ใหม่ (`prisma migrate dev --create-only`) แล้ว review SQL
  ก่อนนำขึ้น production ด้วย `prisma migrate deploy`
- ตัวเลขเงินใช้ `Decimal(18,2)` ไม่ใช้ floating point
- `transactions` มี `@@unique([provider, providerTransactionId])` และ `slips.transactionId` เป็น unique
  เพื่อกันสลิปซ้ำในระดับฐานข้อมูล
- `slips.duplicateOfId` ชี้ไปยังสลิปต้นฉบับ (ไม่ผูก `transactionId` เพราะ unique)

## Backup / Restore

```bash
# backup
docker compose exec -T db pg_dump -U vexis vexis | gzip > vexis-$(date +%F).sql.gz

# restore (ระวัง: เขียนทับข้อมูลปัจจุบัน)
gunzip -c vexis-2026-01-01.sql.gz | docker compose exec -T db psql -U vexis -d vexis
```

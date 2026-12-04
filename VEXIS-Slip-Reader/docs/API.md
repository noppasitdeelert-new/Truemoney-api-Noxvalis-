# VEXIS API Reference

Base URL: `http://localhost:4000/api/v1` (dev) หรือ `http://<domain>/api/v1` (Docker/nginx)
Swagger UI: `/api/docs` · OpenAPI JSON: `/api/v1/openapi.json`

Authentication:

```http
Authorization: Bearer <JWT จาก /auth/login หรือ API Token vex_...>
```

ทุก response มีรูปแบบ

```json
{ "success": true, "data": { }, "pagination": { "page": 1, "pageSize": 20, "total": 0, "totalPages": 1 } }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] } }
```

## Endpoints

| Method | Path | สิทธิ์ |
| --- | --- | --- |
| GET | `/health` | สาธารณะ |
| POST | `/auth/login` | สาธารณะ (rate limit 20 ครั้ง/15 นาที) |
| GET | `/auth/me` | ทุก role |
| POST | `/auth/change-password` | JWT session |
| POST | `/slips/read` | `slips:read` |
| POST | `/slips/verify` | `slips:verify` |
| GET | `/slips/history` | `slips:history` |
| GET | `/slips/:id` | `slips:read` |
| POST | `/statements/read` | `statements:read` |
| GET | `/statements/history` | `statements:history` |
| GET | `/statements/:id` | `statements:read` |
| GET | `/statements/:id/export?format=csv\|xlsx` | `statements:read` |
| GET | `/accounts` | `accounts:read` |
| POST | `/accounts` | ANALYST+ และ `accounts:write` |
| PATCH | `/accounts/:id` | ANALYST+ และ `accounts:write` |
| DELETE | `/accounts/:id` | ADMIN (soft disable) |
| POST | `/accounts/:id/verify` | ANALYST+ และ `accounts:write` |
| GET | `/tokens` | ADMIN + `tokens:read` |
| POST | `/tokens` | ADMIN + `tokens:write` |
| PATCH | `/tokens/:id` | ADMIN + `tokens:write` |
| DELETE | `/tokens/:id` | ADMIN + `tokens:write` |
| GET | `/transactions` | `transactions:read` |
| GET | `/dashboard/summary` | `dashboard:read` |
| GET | `/dashboard/charts` | `dashboard:read` |
| GET | `/dashboard/api-usage` | `dashboard:read` |
| GET | `/users` | ADMIN (session เท่านั้น) |
| POST | `/users` | ADMIN (session เท่านั้น) |
| GET | `/audit-logs` | ADMIN (session เท่านั้น) |
| POST | `/webhooks/:provider` | HMAC signature |

---

## ตัวอย่าง: อ่านสลิป

```bash
curl -X POST http://localhost:4000/api/v1/slips/read \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@slip.jpg" \
  -F "receivingAccountId=00000000-0000-0000-0000-000000000000"
```

```json
{
  "success": true,
  "data": {
    "slip": {
      "id": "8f1c...",
      "status": "UNVERIFIED",
      "amount": "1500",
      "currency": "THB",
      "transferAt": "2026-12-01T02:15:00.000Z",
      "reference": "2026120300123456789",
      "bankName": "Kasikornbank (KBank)",
      "ocrConfidence": 82.4
    },
    "ocr": { "success": true, "confidence": 82.4, "engine": "tesseract.js (tha+eng)", "durationMs": 4210, "variant": "standard" },
    "parsed": { "amount": 1500, "reference": "2026120300123456789", "warnings": [] },
    "warnings": [],
    "verification": null,
    "disclaimer": "OCR อ่านข้อความจากรูปเท่านั้น ..."
  }
}
```

> ถ้า OCR อ่านไม่ได้ ระบบยังบันทึกสลิปพร้อมสถานะ `OCR_FAILED` และคืน `ocr.success = false`

## ตัวอย่าง: ตรวจสอบสลิป

```bash
curl -X POST http://localhost:4000/api/v1/slips/verify \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"slipId":"8f1c...","receivingAccountId":"...","reference":"2026120300123456789"}'
```

```json
{
  "success": true,
  "data": {
    "slipId": "8f1c...",
    "status": "VERIFIED",
    "reason": "ยืนยันธุรกรรมกับผู้ให้บริการสำเร็จ",
    "provider": "bank-http",
    "transactionId": "d2f9...",
    "duplicateOfId": null,
    "checks": { "providerStatus": "SUCCESS", "amountDifference": 0, "destinationMatches": true, "timeDifferenceMinutes": 0 },
    "slip": { "status": "VERIFIED" }
  }
}
```

สถานะที่เป็นไปได้: `VERIFIED`, `DUPLICATE`, `WRONG_ACCOUNT`, `PENDING`, `REJECTED`, `OCR_FAILED`, `UNVERIFIED`

## ตัวอย่าง: ประวัติสลิป

```bash
curl "http://localhost:4000/api/v1/slips/history?page=1&pageSize=20&status=VERIFIED,DUPLICATE&q=20261203" \
  -H "Authorization: Bearer $TOKEN"
```

## ตัวอย่าง: อ่าน Statement

```bash
curl -X POST http://localhost:4000/api/v1/statements/read \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@statement.pdf"
```

```json
{
  "success": true,
  "data": {
    "statement": { "id": "b31d...", "status": "PARTIAL", "entryCount": 4, "totalIn": "5500", "totalOut": "250.5" },
    "entries": [{ "rowIndex": 2, "occurredAt": "2026-11-30T17:00:00.000Z", "description": "โอนเงินเข้า KBANK", "amountIn": "1500", "amountOut": null, "balance": "11500" }],
    "errors": [{ "rowIndex": 6, "reason": "ไม่พบจำนวนเงินหรือยอดคงเหลือในแถวนี้" }],
    "warnings": ["พบรายการที่อาจซ้ำกันที่แถว 4"],
    "summary": { "totalIn": 5500, "totalOut": 250.5, "entryCount": 4, "openingBalance": 10000, "closingBalance": 15249.5 },
    "disclaimer": "Statement นี้เป็นข้อมูลที่ผู้ใช้นำเข้า ..."
  }
}
```

## ตัวอย่าง: สร้าง API Token

```bash
curl -X POST http://localhost:4000/api/v1/tokens \
  -H "Authorization: Bearer $ADMIN_JWT" \
  -H "Content-Type: application/json" \
  -d '{"name":"POS integration","scopes":["slips:read","slips:verify"],"rateLimitPerMin":120,"expiresInDays":365}'
```

```json
{
  "success": true,
  "data": {
    "token": { "id": "f15f...", "name": "POS integration", "tokenPrefix": "vex_OjvTBSj0", "scopes": ["slips:read","slips:verify"], "expiresAt": "2027-12-04T00:33:10.754Z" },
    "plainTextToken": "vex_OjvTBSj0Ah02860hGgHfIBCuXB9tu7VI4LUl5JC-HEI",
    "warning": "คัดลอก Token นี้ทันที ระบบไม่สามารถแสดงซ้ำได้"
  }
}
```

## Rate limiting

- ระดับ IP: `RATE_LIMIT_GLOBAL_PER_MIN` (ค่าเริ่มต้น 240 req/min)
- ระดับ Token: `rateLimitPerMin` ของแต่ละ Token
- Response header: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`
- เกิน limit → HTTP 429 `RATE_LIMITED`

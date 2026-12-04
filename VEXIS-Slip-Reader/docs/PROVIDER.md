# Verification Provider Adapter

VEXIS แยก **การอ่านข้อความ (OCR)** ออกจาก **การตรวจสอบธุรกรรม (Verification)** อย่างชัดเจน
สถานะ `VERIFIED` จะเกิดได้เฉพาะเมื่อมีข้อมูลธุรกรรมจาก Provider ที่เชื่อถือได้เท่านั้น

ไฟล์ที่เกี่ยวข้อง

- `backend/src/services/verification/providers.ts` — interface + HTTP adapter
- `backend/src/services/verification/engine.ts` — กติกาการตรวจสอบและการกันสลิปซ้ำ
- `backend/src/routes/webhooks.ts` — รับข้อมูลธุรกรรมจาก Provider แบบ push

---

## 1. Interface

```ts
interface VerificationProvider {
  readonly name: string;
  isConfigured(): boolean;
  lookup(input: {
    reference?: string;
    providerTransactionId?: string;
    amount?: number;
    occurredAt?: Date;
  }): Promise<
    | { found: true; record: ProviderTransactionRecord }
    | { found: false; reason: string }
  >;
  checkDestination?(accountNumber: string): Promise<{
    verified: boolean;
    accountName?: string;
    reason: string;
  }>;
}
```

`ProviderTransactionRecord`

```ts
{
  providerTransactionId: string; // ต้องไม่ซ้ำ — ใช้เป็น dedupe key
  reference?: string;
  amount: number;
  currency: string;              // ปกติ "THB"
  status: 'SUCCESS' | 'PENDING' | 'FAILED' | 'UNKNOWN';
  senderName?: string;
  senderAccount?: string;
  receiverName?: string;
  receiverAccount?: string;
  occurredAt: Date;
  raw: Record<string, unknown>;  // เก็บลง transactions.rawPayload
}
```

## 2. HTTP Adapter (ค่าเริ่มต้น)

ตั้งค่าใน `.env`

```env
PROVIDER_MODE=http
PROVIDER_NAME=bank-http          # ชื่อที่ใช้เป็น key ในตาราง transactions
PROVIDER_BASE_URL=https://provider.example.com/api
PROVIDER_API_KEY=...
PROVIDER_HMAC_SECRET=...         # แนะนำอย่างยิ่ง
PROVIDER_TIMEOUT_MS=15000
```

สัญญา (contract) ที่ adapter เรียก:

### ค้นหาธุรกรรม

```
GET {PROVIDER_BASE_URL}/transactions/lookup?transactionId=..&reference=..&amount=..&occurredAt=..
Authorization: Bearer {PROVIDER_API_KEY}
X-VEXIS-Timestamp: 1767225600
X-VEXIS-Signature: hex(hmac_sha256(PROVIDER_HMAC_SECRET, `${ts}.GET./transactions/lookup?....`))
```

ตอบกลับ (รูปแบบใดรูปแบบหนึ่ง)

```json
{
  "found": true,
  "data": {
    "transactionId": "2026120300123456789",
    "reference": "REF-001",
    "amount": 1500.0,
    "currency": "THB",
    "status": "SUCCESS",
    "senderName": "SOMCHAI",
    "senderAccount": "xxx-x-x1234-x",
    "receiverName": "VEXIS SHOP",
    "receiverAccount": "1234567890",
    "occurredAt": "2026-12-01T09:15:00+07:00"
  }
}
```

- `404` หรือ `{ "found": false }` → VEXIS บันทึก `PENDING`
- ตอบรูปแบบผิด/อ่าน JSON ไม่ได้ → `PENDING` (ไม่ยืนยัน)
- ถ้าไม่ตั้งค่า `PROVIDER_BASE_URL`/`PROVIDER_API_KEY` → `isConfigured() === false` และผลเป็น `UNVERIFIED`

### ตรวจสอบบัญชีปลายทาง (optional)

```
POST {PROVIDER_BASE_URL}/accounts/verify
{ "accountNumber": "1234567890" }
→ { "verified": true, "accountName": "VEXIS SHOP", "reason": "OK" }
```

## 3. กติกาการตัดสินสถานะ

| เงื่อนไข | สถานะ |
| --- | --- |
| ไม่มีเลขอ้างอิงใด ๆ | `UNVERIFIED` |
| ยังไม่ตั้งค่า provider | `UNVERIFIED` |
| provider ไม่พบธุรกรรม | `PENDING` |
| provider error / timeout | `PENDING` |
| provider status = `FAILED` | `REJECTED` |
| provider status = `PENDING` / `UNKNOWN` | `PENDING` |
| จำนวนเงินต่างเกิน `AMOUNT_TOLERANCE` | `REJECTED` |
| บัญชีปลายทางไม่ตรง | `WRONG_ACCOUNT` |
| เวลาต่างเกิน `VERIFY_SLIP_MAX_AGE_HOURS` | `REJECTED` |
| ธุรกรรมเดียวกันถูกใช้แล้ว | `DUPLICATE` |
| ผ่านทุกข้อ | `VERIFIED` |

## 4. Webhook (push)

```
POST /api/v1/webhooks/{provider}
X-VEXIS-Signature: hex(hmac_sha256(PROVIDER_WEBHOOK_SECRET, rawBody))
```

```json
{
  "eventId": "evt_20261201_0001",
  "transactionId": "2026120300123456789",
  "reference": "REF-001",
  "amount": 1500.0,
  "currency": "THB",
  "status": "SUCCESS",
  "occurredAt": "2026-12-01T09:15:00+07:00",
  "receiverAccount": "1234567890"
}
```

- ตรวจ HMAC จาก **raw body** ก่อนบันทึกทุกครั้ง (ใช้ `PROVIDER_WEBHOOK_SECRET`)
- idempotent ด้วย unique `(provider, externalEventId)`
- event ถูกเก็บใน `webhook_events` และ upsert เข้า `transactions`

## 5. การเพิ่ม Adapter ใหม่

1. สร้างคลาสที่ implements `VerificationProvider` ใน `providers.ts` (หรือไฟล์ใหม่ในโฟลเดอร์เดียวกัน)
2. เพิ่มค่าใน `PROVIDER_MODE` (`env.ts`) และเลือก instantiate ใน `getProvider()`
3. ห้ามคืน `found: true` จากข้อมูลที่ไม่ได้มาจากแหล่งที่เชื่อถือได้
4. เพิ่ม unit test ใน `backend/tests` โดยใช้ `__setProviderForTests()` กับ mock

## 6. ข้อควรระวัง

- การเชื่อมต่อธนาคารจริงต้องมีสัญญา/สิทธิ์จากธนาคารหรือผู้ให้บริการนั้น ๆ
- ห้าม scrape หน้าเว็บธนาคารหรือใช้ endpoint ที่ไม่ได้รับอนุญาต
- จัดเก็บ API key ใน environment variable เท่านั้น (ไม่ในโค้ด/DB/log)
- หมุนคีย์เป็นระยะ และตั้ง `PROVIDER_TLS_VERIFY=true` บน production

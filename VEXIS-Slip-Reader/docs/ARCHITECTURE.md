# Architecture — VEXIS Slip Verification Engine

```
┌──────────────────────────────────────────────────────────────────┐
│  Frontend (React + TS + Tailwind)                                │
│  Overview · Slip Reader · Verification · Statement · Accounts     │
│  API Management · Docs · Settings                                 │
└───────────────────────────────┬──────────────────────────────────┘
                                │ fetch /api/v1 (JWT หรือ API Token)
┌───────────────────────────────▼──────────────────────────────────┐
│  Backend (Node.js + Express + TypeScript)                         │
│                                                                   │
│  routes/            thin HTTP layer + Zod validation              │
│  middleware/        auth · scope · rate limit · upload · logging  │
│  services/ocr       tesseract.js (tha+eng) + sharp preprocessing  │
│  services/slip      parse Thai/English slip text (untrusted)      │
│  services/statement CSV (papaparse) · XLSX (exceljs) · PDF        │
│  services/verification                                           │
│      providers.ts   Provider adapter (HTTP + HMAC)                │
│      engine.ts      decision rules + dedupe + Serializable tx     │
└───────────────┬───────────────────────────────┬──────────────────┘
                │ Prisma                         │ HTTPS/HMAC
┌───────────────▼───────────────┐   ┌───────────▼──────────────────┐
│  PostgreSQL                   │   │  Authorized bank / provider   │
│  users, tokens, accounts      │   │  lookup + destination check   │
│  slips, transactions          │   └──────────────────────────────┘
│  statements, entries          │
│  verification/audit/request logs, webhook events                 │
└───────────────────────────────┘
```

## Separation of concerns

1. **OCR = text extraction only.** Tesseract output is stored in `slips.ocrText` and parsed into
   fields, but nothing from the image is trusted for verification.
2. **Verification = trusted-source comparison.** Only `ProviderTransactionRecord` from a configured
   adapter can produce `VERIFIED`.
3. **Statement = user-supplied data.** Parsed and summarized, clearly labelled as unverified.

## Verification flow

```
POST /slips/verify
  ├─ load slip; require reference or providerTransactionId   → else UNVERIFIED
  ├─ provider.isConfigured()?                                → else UNVERIFIED
  ├─ provider.lookup()                                       → not found  → PENDING
  │                                                          → error      → PENDING
  ├─ status FAILED                                           → REJECTED
  ├─ status PENDING/UNKNOWN                                  → PENDING
  ├─ amount compare (AMOUNT_TOLERANCE)                       → mismatch   → REJECTED
  ├─ destination compare + optional checkDestination()       → mismatch   → WRONG_ACCOUNT
  ├─ time compare (VERIFY_SLIP_MAX_AGE_HOURS)                → mismatch   → REJECTED
  └─ prisma.$transaction(Serializable)
        ├─ upsert transaction on (provider, providerTransactionId)
        ├─ existing slip owning transaction?                 → DUPLICATE
        ├─ update slip.transactionId (UNIQUE)                ← race-safe
        └─ VERIFIED + verification log
```

## Dedupe guarantees

- `transactions.@@unique([provider, providerTransactionId])` — one row per real transaction
- `slips.transactionId @unique` — one slip can own a transaction
- Serializable transaction + retry on `P2034`, fallback on `P2002` → `DUPLICATE`
- **Amount is never the dedupe key**; same amount on a different transaction/day is allowed
  (covered by `tests/verification.test.ts`)

## Statement pipeline

```
upload → magic-byte validation → persist (UUID name)
     → parse (CSV delimiter/header detection | XLSX cells | PDF line heuristics)
     → normalize (dates in Asia/Bangkok, money parsing, debit/credit, balance delta)
     → mark possible duplicates
     → persist statement + entries (single transaction)
     → summary (in/out/count/opening/closing) + groups (day/month)
```

## Frontend structure

- `lib/api.ts` — fetch wrapper, Bearer token, 401 handling, blob download
- `context/AuthContext.tsx` — login/session/role
- `context/ToastContext.tsx` — toast notifications
- `components/ui.tsx` — design system (cards, buttons, modal, states)
- `pages/*` — one page per navigation entry, all responsive (mobile drawer nav)

## Design system

Dark cyber premium: near-black `#05060f`, panels `#0a0c1b`, violet `#7c5cff` + cyan `#22d3ee`
accents, mint/amber/rose semantic status colours, mono font for references/amounts.

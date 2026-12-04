import { env } from '../config/env.js';

const bearer = [{ bearerAuth: [] }];

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const jsonBody = (schema: Record<string, unknown>) => ({
  required: true,
  content: { 'application/json': { schema } },
});

const okResponse = (description: string, schema?: Record<string, unknown>) => ({
  description,
  content: {
    'application/json': {
      schema: schema ?? {
        type: 'object',
        properties: { success: { type: 'boolean' }, data: {} },
      },
    },
  },
});

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: ref('ErrorResponse') } },
});

const pageParams = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
  { name: 'pageSize', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
];

const slipStatus = {
  type: 'string',
  enum: ['VERIFIED', 'DUPLICATE', 'WRONG_ACCOUNT', 'PENDING', 'REJECTED', 'OCR_FAILED', 'UNVERIFIED'],
};

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'VEXIS Slip Verification Engine API',
    version: '1.0.0',
    description: [
      'API สำหรับอ่านสลิปด้วย OCR, ตรวจสอบธุรกรรมกับผู้ให้บริการที่ได้รับอนุญาต, ป้องกันสลิปซ้ำ',
      'และอ่าน Statement ธนาคาร (PDF / CSV / XLSX)',
      '',
      '**ข้อจำกัดสำคัญ:** OCR อ่านข้อความจากรูปเท่านั้น ระบบจะไม่คืนสถานะ `VERIFIED`',
      'หากไม่ได้รับข้อมูลธุรกรรมจากแหล่งข้อมูลที่เชื่อถือได้ (Provider) และ Statement',
      'เป็นข้อมูลที่ผู้ใช้นำเข้า ระบบไม่รับรองความถูกต้องของเอกสารต้นฉบับ',
      '',
      `เจ้าของระบบ: **${env.APP_OWNER}** | Copyright (c) 2026 Newgamer`,
    ].join('\n'),
  },
  servers: [{ url: env.API_PUBLIC_URL, description: 'Current deployment' }],
  tags: [
    { name: 'Health' },
    { name: 'Auth' },
    { name: 'Slips' },
    { name: 'Statements' },
    { name: 'Accounts' },
    { name: 'Tokens' },
    { name: 'Transactions' },
    { name: 'Dashboard' },
    { name: 'Users' },
    { name: 'Audit' },
    { name: 'Webhooks' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        description:
          'ใช้ JWT จาก /api/v1/auth/login หรือ API Token (ขึ้นต้นด้วย vex_) พร้อม scope ที่กำหนด',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string' },
              details: {},
            },
          },
        },
      },
      SlipStatus: slipStatus,
      Slip: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          status: ref('SlipStatus'),
          imagePath: { type: 'string' },
          imageMime: { type: 'string' },
          imageSize: { type: 'integer' },
          imageSha256: { type: 'string' },
          ocrText: { type: 'string', nullable: true },
          ocrConfidence: { type: 'number', nullable: true },
          parsed: { type: 'object', nullable: true },
          senderName: { type: 'string', nullable: true },
          receiverName: { type: 'string', nullable: true },
          bankName: { type: 'string', nullable: true },
          amount: { type: 'string', example: '1500.00', nullable: true },
          currency: { type: 'string', example: 'THB' },
          transferAt: { type: 'string', format: 'date-time', nullable: true },
          reference: { type: 'string', nullable: true },
          providerTransactionId: { type: 'string', nullable: true },
          verificationNote: { type: 'string', nullable: true },
          rejectionReason: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      ReceivingAccount: {
        type: 'object',
        required: ['label', 'bankCode', 'bankName', 'accountName', 'accountNumber'],
        properties: {
          id: { type: 'string', format: 'uuid', readOnly: true },
          label: { type: 'string', example: 'บัญชีหลัก ร้าน VEXIS' },
          bankCode: { type: 'string', example: 'KBANK' },
          bankName: { type: 'string', example: 'Kasikornbank (KBank)' },
          accountName: { type: 'string', example: 'นาย นิวเกมเมอร์' },
          accountNumber: { type: 'string', example: '1234567890' },
          promptpayId: { type: 'string', nullable: true, example: '0812345678' },
          isPrimary: { type: 'boolean' },
          isActive: { type: 'boolean' },
          verifiedAt: { type: 'string', format: 'date-time', nullable: true },
          verificationNote: { type: 'string', nullable: true },
        },
      },
      StatementSummary: {
        type: 'object',
        properties: {
          totalIn: { type: 'number' },
          totalOut: { type: 'number' },
          entryCount: { type: 'integer' },
          openingBalance: { type: 'number', nullable: true },
          closingBalance: { type: 'number', nullable: true },
        },
      },
    },
  },
  security: bearer,
  paths: {
    '/api/v1/health': {
      get: {
        tags: ['Health'],
        summary: 'ตรวจสอบสถานะระบบและฐานข้อมูล',
        security: [],
        responses: { '200': okResponse('Healthy'), '503': okResponse('Degraded') },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'เข้าสู่ระบบด้วยอีเมลและรหัสผ่าน (คืน JWT)',
        security: [],
        requestBody: jsonBody({
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email' },
            password: { type: 'string', format: 'password' },
          },
        }),
        responses: {
          '200': okResponse('Login success'),
          '401': errorResponse('Invalid credentials'),
          '429': errorResponse('Rate limited'),
        },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'ข้อมูลผู้ใช้ปัจจุบัน',
        responses: { '200': okResponse('Current user'), '401': errorResponse('Unauthorized') },
      },
    },
    '/api/v1/slips/read': {
      post: {
        tags: ['Slips'],
        summary: 'อัปโหลดสลิปและอ่านข้อความด้วย OCR (ไม่อยู่ในสถานะ VERIFIED)',
        description:
          'ต้องใช้ scope `slips:read` รองรับ JPG, JPEG, PNG, WebP ขนาดไม่เกิน MAX_SLIP_UPLOAD_MB',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file'],
                properties: {
                  file: { type: 'string', format: 'binary' },
                  receivingAccountId: { type: 'string', format: 'uuid' },
                },
              },
            },
          },
        },
        responses: {
          '201': okResponse('OCR result and parsed fields'),
          '400': errorResponse('Invalid request'),
          '415': errorResponse('Unsupported media type'),
          '413': errorResponse('File too large'),
        },
      },
    },
    '/api/v1/slips/verify': {
      post: {
        tags: ['Slips'],
        summary: 'ตรวจสอบสลิปกับผู้ให้บริการที่เชื่อถือได้',
        description:
          'ใช้ scope `slips:verify` สถานะที่คืน: VERIFIED, DUPLICATE, WRONG_ACCOUNT, PENDING, REJECTED, UNVERIFIED',
        requestBody: jsonBody({
          type: 'object',
          required: ['slipId'],
          properties: {
            slipId: { type: 'string', format: 'uuid' },
            receivingAccountId: { type: 'string', format: 'uuid' },
            reference: { type: 'string' },
            providerTransactionId: { type: 'string' },
          },
        }),
        responses: {
          '200': okResponse('Verification outcome'),
          '400': errorResponse('Invalid request'),
          '404': errorResponse('Slip not found'),
        },
      },
    },
    '/api/v1/slips/history': {
      get: {
        tags: ['Slips'],
        summary: 'ประวัติการอ่าน/ตรวจสอบสลิป',
        parameters: [
          ...pageParams,
          { name: 'status', in: 'query', schema: { type: 'string' }, description: 'เช่น VERIFIED,DUPLICATE' },
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
        ],
        responses: { '200': okResponse('Paginated slips') },
      },
    },
    '/api/v1/slips/{id}': {
      get: {
        tags: ['Slips'],
        summary: 'รายละเอียดสลิปพร้อมประวัติการตรวจสอบ',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': okResponse('Slip detail'), '404': errorResponse('Not found') },
      },
    },
    '/api/v1/statements/read': {
      post: {
        tags: ['Statements'],
        summary: 'อัปโหลด Statement (PDF / CSV / XLSX) และอ่านรายการเดินบัญชี',
        description: 'ใช้ scope `statements:read` — ผลลัพธ์เป็นข้อมูลที่ผู้ใช้นำเข้า ไม่รับรองความถูกต้อง',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file'],
                properties: { file: { type: 'string', format: 'binary' } },
              },
            },
          },
        },
        responses: {
          '201': okResponse('Parsed statement, entries, warnings'),
          '415': errorResponse('Unsupported file'),
        },
      },
    },
    '/api/v1/statements/history': {
      get: {
        tags: ['Statements'],
        summary: 'ประวัติ Statement ที่นำเข้า',
        parameters: [...pageParams, { name: 'status', in: 'query', schema: { type: 'string' } }],
        responses: { '200': okResponse('Paginated statements') },
      },
    },
    '/api/v1/statements/{id}': {
      get: {
        tags: ['Statements'],
        summary: 'รายการเดินบัญชีพร้อมสรุปและกราฟ',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ...pageParams,
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'minAmount', in: 'query', schema: { type: 'number' } },
          { name: 'maxAmount', in: 'query', schema: { type: 'number' } },
          { name: 'direction', in: 'query', schema: { type: 'string', enum: ['IN', 'OUT'] } },
          { name: 'duplicatesOnly', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
        ],
        responses: { '200': okResponse('Statement entries'), '404': errorResponse('Not found') },
      },
    },
    '/api/v1/statements/{id}/export': {
      get: {
        tags: ['Statements'],
        summary: 'ส่งออก Statement เป็น CSV หรือ Excel',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'format', in: 'query', schema: { type: 'string', enum: ['csv', 'xlsx'], default: 'csv' } },
        ],
        responses: {
          '200': {
            description: 'File download',
            content: {
              'text/csv': { schema: { type: 'string', format: 'binary' } },
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
                schema: { type: 'string', format: 'binary' },
              },
            },
          },
        },
      },
    },
    '/api/v1/accounts': {
      get: {
        tags: ['Accounts'],
        summary: 'รายการบัญชีรับเงิน',
        parameters: [
          { name: 'includeInactive', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
        ],
        responses: { '200': okResponse('Accounts') },
      },
      post: {
        tags: ['Accounts'],
        summary: 'เพิ่มบัญชีรับเงิน (ต้องมีสิทธิ์ ANALYST ขึ้นไป)',
        requestBody: jsonBody(ref('ReceivingAccount')),
        responses: {
          '201': okResponse('Created'),
          '400': errorResponse('Validation error'),
          '409': errorResponse('Duplicate account'),
        },
      },
    },
    '/api/v1/accounts/{id}': {
      patch: {
        tags: ['Accounts'],
        summary: 'แก้ไขบัญชีรับเงิน',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: jsonBody(ref('ReceivingAccount')),
        responses: { '200': okResponse('Updated'), '404': errorResponse('Not found') },
      },
      delete: {
        tags: ['Accounts'],
        summary: 'ปิดใช้งานบัญชี (soft delete, ไม่ลบข้อมูลเดิม)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': okResponse('Disabled'), '403': errorResponse('Admin only') },
      },
    },
    '/api/v1/accounts/{id}/verify': {
      post: {
        tags: ['Accounts'],
        summary: 'ตรวจสอบบัญชีปลายทางกับ Provider',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': okResponse('Destination check result'),
          '400': errorResponse('Provider not configured'),
          '503': errorResponse('Provider unavailable'),
        },
      },
    },
    '/api/v1/tokens': {
      get: {
        tags: ['Tokens'],
        summary: 'รายการ API Token (admin)',
        responses: { '200': okResponse('Tokens (hash never returned)') },
      },
      post: {
        tags: ['Tokens'],
        summary: 'สร้าง API Token (แสดง Plain text ครั้งเดียว)',
        requestBody: jsonBody({
          type: 'object',
          required: ['name', 'scopes'],
          properties: {
            name: { type: 'string', example: 'POS integration' },
            scopes: {
              type: 'array',
              items: { type: 'string' },
              example: ['slips:read', 'slips:verify'],
            },
            rateLimitPerMin: { type: 'integer', default: 60 },
            expiresInDays: { type: 'integer', example: 365 },
          },
        }),
        responses: { '201': okResponse('Created token with plainTextToken'), '403': errorResponse('Admin only') },
      },
    },
    '/api/v1/tokens/{id}': {
      patch: {
        tags: ['Tokens'],
        summary: 'แก้ไข/เปิด-ปิด/เพิกถอน API Token',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: jsonBody({
          type: 'object',
          properties: {
            name: { type: 'string' },
            isActive: { type: 'boolean' },
            rateLimitPerMin: { type: 'integer' },
            scopes: { type: 'array', items: { type: 'string' } },
            expiresAt: { type: 'string', format: 'date-time', nullable: true },
          },
        }),
        responses: { '200': okResponse('Updated') },
      },
      delete: {
        tags: ['Tokens'],
        summary: 'เพิกถอน API Token',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': okResponse('Revoked') },
      },
    },
    '/api/v1/transactions': {
      get: {
        tags: ['Transactions'],
        summary: 'รายการธุรกรรมที่ยืนยันแล้วจาก Provider',
        parameters: pageParams,
        responses: { '200': okResponse('Transactions') },
      },
    },
    '/api/v1/dashboard/summary': {
      get: {
        tags: ['Dashboard'],
        summary: 'สรุปภาพรวมผู้ดูแล',
        responses: { '200': okResponse('Summary') },
      },
    },
    '/api/v1/dashboard/charts': {
      get: {
        tags: ['Dashboard'],
        summary: 'ข้อมูลกราฟรายวัน/รายเดือน และรายรับ-รายจ่ายจาก Statement',
        responses: { '200': okResponse('Chart series') },
      },
    },
    '/api/v1/users': {
      get: {
        tags: ['Users'],
        summary: 'รายการผู้ใช้ (admin)',
        responses: { '200': okResponse('Users') },
      },
      post: {
        tags: ['Users'],
        summary: 'สร้างผู้ใช้และกำหนดสิทธิ์ (admin)',
        requestBody: jsonBody({
          type: 'object',
          required: ['email', 'name', 'password'],
          properties: {
            email: { type: 'string', format: 'email' },
            name: { type: 'string' },
            password: { type: 'string', minLength: 10 },
            role: { type: 'string', enum: ['ADMIN', 'ANALYST', 'VIEWER'] },
          },
        }),
        responses: { '201': okResponse('Created') },
      },
    },
    '/api/v1/audit-logs': {
      get: {
        tags: ['Audit'],
        summary: 'Audit log (admin)',
        parameters: pageParams,
        responses: { '200': okResponse('Audit logs') },
      },
    },
    '/api/v1/webhooks/{provider}': {
      post: {
        tags: ['Webhooks'],
        summary: 'รับข้อมูลธุรกรรมจาก Provider (HMAC signature required)',
        security: [],
        parameters: [
          { name: 'provider', in: 'path', required: true, schema: { type: 'string' } },
          {
            name: 'X-VEXIS-Signature',
            in: 'header',
            schema: { type: 'string' },
            description: 'hex(HMAC-SHA256(raw body, PROVIDER_WEBHOOK_SECRET))',
          },
        ],
        requestBody: jsonBody({
          type: 'object',
          required: ['eventId', 'transactionId', 'amount', 'occurredAt'],
          properties: {
            eventId: { type: 'string' },
            transactionId: { type: 'string' },
            reference: { type: 'string' },
            amount: { type: 'number' },
            currency: { type: 'string', default: 'THB' },
            status: { type: 'string', enum: ['SUCCESS', 'PENDING', 'FAILED', 'UNKNOWN'] },
            occurredAt: { type: 'string', format: 'date-time' },
            senderName: { type: 'string' },
            senderAccount: { type: 'string' },
            receiverName: { type: 'string' },
            receiverAccount: { type: 'string' },
          },
        }),
        responses: {
          '202': okResponse('Accepted'),
          '401': errorResponse('Invalid signature'),
          '503': errorResponse('Webhook not configured'),
        },
      },
    },
  },
};

import 'dotenv/config';
import { z } from 'zod';

const boolFromString = z
  .string()
  .optional()
  .transform((v) => (v === undefined ? false : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_NAME: z.string().default('VEXIS Slip Verification Engine'),
  APP_OWNER: z.string().default('newgamer'),
  API_PUBLIC_URL: z.string().url().default('http://localhost:4000'),
  FRONTEND_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('12h'),

  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_SLIP_UPLOAD_MB: z.coerce.number().min(1).max(25).default(8),
  MAX_STATEMENT_UPLOAD_MB: z.coerce.number().min(1).max(50).default(20),
  // Optional: serve a built SPA from the API process (single-service deployments)
  SERVE_FRONTEND_DIR: z.string().optional(),

  OCR_LANG: z.string().default('tha+eng'),
  OCR_LANG_PATH: z.string().optional(),
  OCR_CACHE_DIR: z.string().default('./.ocr-cache'),

  // Verification provider. "disabled" = no trusted source configured.
  PROVIDER_MODE: z.enum(['disabled', 'http']).default('disabled'),
  PROVIDER_NAME: z.string().default('bank-http'),
  PROVIDER_BASE_URL: z.string().optional(),
  PROVIDER_API_KEY: z.string().optional(),
  PROVIDER_HMAC_SECRET: z.string().optional(),
  PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  PROVIDER_WEBHOOK_SECRET: z.string().optional(),
  PROVIDER_ALLOW_INSECURE_HTTP: boolFromString,
  PROVIDER_TLS_VERIFY: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : !['0', 'false', 'no'].includes(v.toLowerCase()))),

  // Business rules for verification
  VERIFY_SLIP_MAX_AGE_HOURS: z.coerce.number().int().min(1).max(720).default(72),
  VERIFY_REQUIRE_DESTINATION_ACCOUNT: boolFromString,
  AMOUNT_TOLERANCE: z.coerce.number().min(0).max(1000).default(0),
  AUTO_VERIFY_ON_READ: boolFromString,

  RATE_LIMIT_GLOBAL_PER_MIN: z.coerce.number().int().min(10).default(240),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  TRUST_PROXY: boolFromString,
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(10).optional(),
  ADMIN_NAME: z.string().default('newgamer'),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  // Fail fast: the API must never start with an invalid security configuration.
  console.error(`\n[VEXIS] Invalid environment configuration:\n${issues}\n`);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  isProduction: parsed.data.NODE_ENV === 'production',
  maxSlipBytes: parsed.data.MAX_SLIP_UPLOAD_MB * 1024 * 1024,
  maxStatementBytes: parsed.data.MAX_STATEMENT_UPLOAD_MB * 1024 * 1024,
};

export type Env = typeof env;

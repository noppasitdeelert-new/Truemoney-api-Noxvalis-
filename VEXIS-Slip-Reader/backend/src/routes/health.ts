import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { asyncHandler } from '../lib/security.js';
import { sendOk } from '../lib/http.js';
import { env } from '../config/env.js';
import { authenticate } from '../middleware/auth.js';
import { getProvider } from '../services/verification/providers.js';
import fs from 'node:fs';
import path from 'node:path';

const router = Router();
export const startedAt = new Date();

router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    const provider = getProvider();
    let database = 'ok';
    let databaseLatencyMs: number | null = null;

    const start = Date.now();
    try {
      await prisma.$queryRaw`SELECT 1`;
      databaseLatencyMs = Date.now() - start;
    } catch {
      database = 'unavailable';
    }

    const healthy = database === 'ok';
    res.status(healthy ? 200 : 503).json({
      success: healthy,
      data: {
        status: healthy ? 'ok' : 'degraded',
        service: 'vexis-api',
        version: '1.0.0',
        owner: env.APP_OWNER,
        environment: env.NODE_ENV,
        uptimeSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000),
        timestamp: new Date().toISOString(),
        database,
        databaseLatencyMs,
        provider: { name: provider.name, mode: env.PROVIDER_MODE, configured: provider.isConfigured() },
        ocr: { languages: env.OCR_LANG },
      },
    });
  }),
);

router.get(
  '/system/info',
  authenticate,
  asyncHandler(async (_req, res) => {
    const uploadRoot = path.resolve(env.UPLOAD_DIR);
    let uploadWritable = false;
    try {
      await fs.promises.access(uploadRoot, fs.constants.W_OK);
      uploadWritable = true;
    } catch {
      uploadWritable = false;
    }

    sendOk(res, {
      app: {
        name: env.APP_NAME,
        owner: env.APP_OWNER,
        version: '1.0.0',
        environment: env.NODE_ENV,
        apiUrl: env.API_PUBLIC_URL,
        startedAt,
      },
      limits: {
        maxSlipUploadMb: env.MAX_SLIP_UPLOAD_MB,
        maxStatementUploadMb: env.MAX_STATEMENT_UPLOAD_MB,
        rateLimitPerMin: env.RATE_LIMIT_GLOBAL_PER_MIN,
      },
      verification: {
        mode: env.PROVIDER_MODE,
        provider: getProvider().name,
        configured: getProvider().isConfigured(),
        requireDestinationAccount: env.VERIFY_REQUIRE_DESTINATION_ACCOUNT,
        maxAgeHours: env.VERIFY_SLIP_MAX_AGE_HOURS,
        amountTolerance: env.AMOUNT_TOLERANCE,
        autoVerifyOnRead: env.AUTO_VERIFY_ON_READ,
      },
      ocr: {
        engine: 'tesseract.js',
        languages: env.OCR_LANG,
        langPath: env.OCR_LANG_PATH ?? null,
      },
      storage: { uploadDir: uploadRoot, writable: uploadWritable },
      security: {
        jwtExpiresIn: env.JWT_EXPIRES_IN,
        trustProxy: env.TRUST_PROXY,
      },
    });
  }),
);

export default router;

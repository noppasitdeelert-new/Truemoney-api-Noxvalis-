import fs from 'node:fs';
import path from 'node:path';
import express, { type Request } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { openApiDocument } from './docs/openapi.js';
import { requestTimer, apiRequestLogger } from './middleware/observability.js';
import { globalRateLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { logger } from './lib/logger.js';
import authRoutes from './routes/auth.js';
import slipRoutes from './routes/slips.js';
import statementRoutes from './routes/statements.js';
import accountRoutes from './routes/accounts.js';
import tokenRoutes from './routes/tokens.js';
import transactionRoutes from './routes/transactions.js';
import dashboardRoutes from './routes/dashboard.js';
import userRoutes from './routes/users.js';
import auditRoutes from './routes/audit.js';
import webhookRoutes from './routes/webhooks.js';
import healthRoutes from './routes/health.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY ? 1 : false);

  const allowedOrigins = [
    ...env.FRONTEND_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean),
    new URL(env.API_PUBLIC_URL).origin,
  ];

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: env.isProduction
        ? undefined
        : false, // Swagger UI needs inline assets in development
    }),
  );

  const corsOptions: cors.CorsOptions = {
    origin(origin, callback) {
      if (!origin) return callback(null, true); // curl / server-to-server
      if (allowedOrigins.includes(origin)) return callback(null, true);
      if (!env.isProduction) return callback(null, true); // dev previews
      return callback(new Error(`Origin ${origin} is not allowed by CORS`));
    },
    credentials: true,
  };
  const corsMiddleware = cors(corsOptions);

  // Requests from the same host as the app are never cross-origin, so they must
  // pass even before API_PUBLIC_URL is updated to the final deployment domain.
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        const requestHost = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
          .split(',')[0]
          ?.trim();
        if (originHost && requestHost && originHost === requestHost) return next();
      } catch {
        /* malformed Origin falls through to CORS */
      }
    }
    return corsMiddleware(req, res, next);
  });

  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: '2mb' }));

  app.use(requestTimer);
  app.use(apiRequestLogger);

  // API documentation
  app.get('/api/v1/openapi.json', (req, res) => {
    // Until API_PUBLIC_URL is configured for the deployment domain, point
    // Swagger at the origin that actually served the document.
    if (!env.API_PUBLIC_URL || env.API_PUBLIC_URL.includes('localhost')) {
      res.json({
        ...openApiDocument,
        servers: [{ url: `${req.protocol}://${req.get('host')}`, description: 'This deployment' }],
      });
      return;
    }
    res.json(openApiDocument);
  });
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
      customSiteTitle: 'VEXIS API Documentation',
      swaggerOptions: { persistAuthorization: true },
    }),
  );

  // When the built SPA is served by this process, "/" belongs to the web console.
  if (!env.SERVE_FRONTEND_DIR) {
    app.get('/', (_req, res) => {
      res.json({
        service: 'VEXIS Slip Verification Engine API',
        owner: env.APP_OWNER,
        version: '1.0.0',
        docs: '/api/docs',
        health: '/api/v1/health',
        notice:
          'OCR text is never proof of payment. VERIFIED requires a record from a configured trusted provider.',
      });
    });
  }

  app.use('/api/v1', globalRateLimiter);
  app.use('/api/v1', healthRoutes);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/slips', slipRoutes);
  app.use('/api/v1/statements', statementRoutes);
  app.use('/api/v1/accounts', accountRoutes);
  app.use('/api/v1/tokens', tokenRoutes);
  app.use('/api/v1/transactions', transactionRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/audit-logs', auditRoutes);
  app.use('/api/v1/webhooks', webhookRoutes);

  // Optional single-service deployment: serve the built SPA from the API process.
  if (env.SERVE_FRONTEND_DIR) {
    const frontendDir = path.resolve(env.SERVE_FRONTEND_DIR);
    if (fs.existsSync(path.join(frontendDir, 'index.html'))) {
      app.use(
        express.static(frontendDir, {
          index: false,
          maxAge: '30d',
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-store');
          },
        }),
      );
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        res.setHeader('Cache-Control', 'no-store');
        res.sendFile(path.join(frontendDir, 'index.html'));
      });
      logger.info({ frontendDir }, 'serving built frontend from API process');
    } else {
      logger.warn({ frontendDir }, 'SERVE_FRONTEND_DIR set but index.html not found');
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  logger.info(
    { env: env.NODE_ENV, provider: env.PROVIDER_MODE, cors: allowedOrigins },
    'VEXIS API initialised',
  );

  return app;
}

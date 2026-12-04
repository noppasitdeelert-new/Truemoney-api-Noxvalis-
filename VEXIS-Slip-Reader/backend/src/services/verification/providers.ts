import { z } from 'zod';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { hmacSha256Hex } from '../../lib/security.js';

export interface ProviderTransactionRecord {
  providerTransactionId: string;
  reference?: string;
  amount: number;
  currency: string;
  status: 'SUCCESS' | 'PENDING' | 'FAILED' | 'UNKNOWN';
  senderName?: string;
  senderAccount?: string;
  receiverName?: string;
  receiverAccount?: string;
  occurredAt: Date;
  raw: Record<string, unknown>;
}

export interface LookupInput {
  reference?: string;
  providerTransactionId?: string;
  amount?: number;
  occurredAt?: Date;
}

export type LookupResult =
  | { found: true; record: ProviderTransactionRecord }
  | { found: false; reason: string };

export interface DestinationCheck {
  verified: boolean;
  accountName?: string;
  reason: string;
}

export interface VerificationProvider {
  readonly name: string;
  isConfigured(): boolean;
  lookup(input: LookupInput): Promise<LookupResult>;
  checkDestination?(accountNumber: string): Promise<DestinationCheck>;
}

/** Provider used when no trusted source is configured. It never guesses. */
export class DisabledProvider implements VerificationProvider {
  readonly name = 'disabled';
  isConfigured(): boolean {
    return false;
  }
  async lookup(): Promise<LookupResult> {
    return { found: false, reason: 'NO_PROVIDER_CONFIGURED' };
  }
}

const ProviderResponseSchema = z
  .object({
    transactionId: z.string().min(3),
    reference: z.string().optional(),
    amount: z.union([z.number(), z.string()]),
    currency: z.string().default('THB'),
    status: z.enum(['SUCCESS', 'PENDING', 'FAILED', 'UNKNOWN']).default('SUCCESS'),
    senderName: z.string().optional(),
    senderAccount: z.string().optional(),
    receiverName: z.string().optional(),
    receiverAccount: z.string().optional(),
    occurredAt: z.string(),
  })
  .passthrough();

const LookupEnvelope = z.object({
  found: z.boolean().optional(),
  data: ProviderResponseSchema.optional(),
  transaction: ProviderResponseSchema.optional(),
  message: z.string().optional(),
});

/**
 * Generic HTTP adapter for an authorized bank / payment-verification provider.
 *
 * Contract (see docs/PROVIDER.md):
 *   GET  {PROVIDER_BASE_URL}/transactions/lookup?transactionId=..&reference=..
 *   POST {PROVIDER_BASE_URL}/accounts/verify   { accountNumber }
 *   Headers: Authorization: Bearer <PROVIDER_API_KEY>
 *            X-VEXIS-Timestamp: <unix seconds>
 *            X-VEXIS-Signature: hex(hmac_sha256(PROVIDER_HMAC_SECRET, `${ts}.${method}.${path}`))
 *
 * If the provider is unreachable or returns an unexpected shape, this adapter
 * throws: the verification engine then records PENDING and never VERIFIED.
 */
export class HttpVerificationProvider implements VerificationProvider {
  readonly name: string;

  constructor() {
    this.name = env.PROVIDER_NAME;
  }

  isConfigured(): boolean {
    return Boolean(env.PROVIDER_BASE_URL && env.PROVIDER_API_KEY);
  }

  private assertSecureUrl(url: URL): void {
    const isLocalhost = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
    if (url.protocol !== 'https:' && !isLocalhost && !env.PROVIDER_ALLOW_INSECURE_HTTP) {
      throw new Error('Provider base URL must use HTTPS (set PROVIDER_ALLOW_INSECURE_HTTP=true only for tests)');
    }
  }

  private headers(method: string, pathWithQuery: string): Record<string, string> {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${env.PROVIDER_API_KEY}`,
      'X-VEXIS-Timestamp': timestamp,
    };
    if (env.PROVIDER_HMAC_SECRET) {
      headers['X-VEXIS-Signature'] = hmacSha256Hex(
        env.PROVIDER_HMAC_SECRET,
        `${timestamp}.${method}.${pathWithQuery}`,
      );
    }
    return headers;
  }

  private async request(pathWithQuery: string, init: RequestInit): Promise<unknown> {
    if (!this.isConfigured()) throw new Error('PROVIDER_NOT_CONFIGURED');
    const base = env.PROVIDER_BASE_URL!.replace(/\/+$/, '');
    const url = new URL(`${base}${pathWithQuery}`);
    this.assertSecureUrl(url);

    const method = (init.method ?? 'GET').toUpperCase();
    const response = await fetch(url, {
      ...init,
      headers: { ...this.headers(method, `${url.pathname}${url.search}`), ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(env.PROVIDER_TIMEOUT_MS),
    });

    if (response.status === 404) return { found: false };
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Provider responded ${response.status}: ${body.slice(0, 300)}`);
    }
    return response.json();
  }

  async lookup(input: LookupInput): Promise<LookupResult> {
    const params = new URLSearchParams();
    if (input.providerTransactionId) params.set('transactionId', input.providerTransactionId);
    if (input.reference) params.set('reference', input.reference);
    if (input.amount !== undefined) params.set('amount', String(input.amount));
    if (input.occurredAt) params.set('occurredAt', input.occurredAt.toISOString());

    const payload = await this.request(`/transactions/lookup?${params.toString()}`, { method: 'GET' });
    return this.mapLookupResponse(payload);
  }

  private mapLookupResponse(payload: unknown): LookupResult {
    const envelope = LookupEnvelope.safeParse(payload);
    if (!envelope.success) {
      logger.warn({ issues: envelope.error.issues }, 'unexpected provider response shape');
      throw new Error('PROVIDER_RESPONSE_INVALID');
    }

    if (envelope.data.found === false) {
      return { found: false, reason: envelope.data.message ?? 'NOT_FOUND_AT_PROVIDER' };
    }

    const record = envelope.data.data ?? envelope.data.transaction;
    if (!record) return { found: false, reason: envelope.data.message ?? 'NOT_FOUND_AT_PROVIDER' };

    const amount = Number(record.amount);
    if (!Number.isFinite(amount)) throw new Error('PROVIDER_RESPONSE_INVALID_AMOUNT');

    const occurredAt = new Date(record.occurredAt);
    if (Number.isNaN(occurredAt.getTime())) throw new Error('PROVIDER_RESPONSE_INVALID_DATE');

    return {
      found: true,
      record: {
        providerTransactionId: record.transactionId,
        reference: record.reference,
        amount,
        currency: record.currency ?? 'THB',
        status: record.status,
        senderName: record.senderName,
        senderAccount: record.senderAccount,
        receiverName: record.receiverName,
        receiverAccount: record.receiverAccount,
        occurredAt,
        raw: envelope.data as Record<string, unknown>,
      },
    };
  }

  async checkDestination(accountNumber: string): Promise<DestinationCheck> {
    const payload = await this.request('/accounts/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountNumber }),
    });
    const schema = z.object({
      verified: z.boolean(),
      accountName: z.string().optional(),
      reason: z.string().optional(),
    });
    const parsed = schema.safeParse(payload);
    if (!parsed.success) throw new Error('PROVIDER_RESPONSE_INVALID');
    return {
      verified: parsed.data.verified,
      accountName: parsed.data.accountName,
      reason: parsed.data.reason ?? (parsed.data.verified ? 'ACCOUNT_VERIFIED' : 'ACCOUNT_NOT_VERIFIED'),
    };
  }
}

let providerInstance: VerificationProvider | null = null;

export function getProvider(): VerificationProvider {
  if (providerInstance) return providerInstance;
  providerInstance =
    env.PROVIDER_MODE === 'http' ? new HttpVerificationProvider() : new DisabledProvider();
  return providerInstance;
}

/** Test hook: replace the provider (e.g. an authorized mock in integration tests). */
export function __setProviderForTests(provider: VerificationProvider | null): void {
  providerInstance = provider;
}

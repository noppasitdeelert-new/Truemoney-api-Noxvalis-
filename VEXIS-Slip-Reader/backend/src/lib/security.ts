import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from './errors.js';

export function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export const API_TOKEN_PREFIX = 'vex_';

export interface GeneratedApiToken {
  raw: string;
  hash: string;
  prefix: string;
}

/**
 * The raw token is returned to the caller exactly once. Only the SHA-256 hash is stored.
 */
export function generateApiToken(): GeneratedApiToken {
  const raw = `${API_TOKEN_PREFIX}${crypto.randomBytes(32).toString('base64url')}`;
  return {
    raw,
    hash: sha256Hex(raw),
    prefix: raw.slice(0, 12),
  };
}

export function maskAccountNumber(accountNumber: string): string {
  const digits = accountNumber.replace(/\s+/g, '');
  if (digits.length <= 4) return '*'.repeat(digits.length);
  return `${'*'.repeat(Math.max(digits.length - 4, 0))}${digits.slice(-4)}`;
}

export function maskName(name: string | null | undefined): string {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  return parts
    .map((p, i) => (i === 0 ? p : `${p.slice(0, 1)}${'*'.repeat(Math.max(p.length - 1, 0))}`))
    .join(' ');
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hmacSha256Hex(secret: string, payload: string | Buffer): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function verifyHmacSignature(
  secret: string,
  payload: string | Buffer,
  signature: string | undefined,
): boolean {
  if (!signature) return false;
  const normalized = signature.startsWith('sha256=') ? signature.slice(7) : signature;
  const expected = hmacSha256Hex(secret, payload);
  if (normalized.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(normalized, 'utf8'), Buffer.from(expected, 'utf8'));
}

/** Wraps async route handlers so rejected promises reach the error handler. */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };
}

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  return new AppError(500, 'INTERNAL_ERROR', 'Unexpected server error');
}

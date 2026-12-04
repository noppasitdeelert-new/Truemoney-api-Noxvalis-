import { PrismaClient } from '@prisma/client';

declare global {
  // eslint-disable-next-line no-var
  var __vexisPrisma: PrismaClient | undefined;
}

export const prisma =
  globalThis.__vexisPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalThis.__vexisPrisma = prisma;
}

/**
 * Serializes Prisma Decimal / Date / BigInt values for JSON responses.
 */
export function toJsonSafe<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_key, v) => {
      if (typeof v === 'bigint') return v.toString();
      if (v && typeof v === 'object' && typeof (v as { toFixed?: unknown }).toFixed === 'function') {
        return Number(v as unknown as number);
      }
      return v;
    }),
  ) as T;
}

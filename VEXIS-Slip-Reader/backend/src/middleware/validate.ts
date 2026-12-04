import type { Request, Response, NextFunction } from 'express';
import { ZodError, type ZodTypeAny } from 'zod';

type Source = 'body' | 'query' | 'params';

/**
 * Validates and replaces the request section with parsed data (so numbers,
 * dates and enums arrive typed at the handler). Zod errors map to HTTP 400.
 */
export function validate(schema: ZodTypeAny, source: Source = 'body') {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const parsed = schema.parse(req[source]);
      if (source === 'query') {
        // Express 5 makes req.query read-only; keep the original object but
        // expose parsed values through res.locals for handlers that need them.
        res.locals.query = parsed;
      } else {
        req[source] = parsed;
      }
      next();
    } catch (err) {
      if (err instanceof ZodError) return next(err);
      next(err);
    }
  };
}

export function parsePagination(query: Record<string, unknown>): {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
} {
  const page = Math.max(Number(query.page ?? 1) || 1, 1);
  const pageSize = Math.min(Math.max(Number(query.pageSize ?? 20) || 20, 1), 100);
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

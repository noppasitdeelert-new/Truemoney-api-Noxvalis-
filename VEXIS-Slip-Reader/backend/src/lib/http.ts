import type { Response } from 'express';

export function sendOk<T>(res: Response, data: T, status = 200, meta?: Record<string, unknown>): void {
  res.status(status).json({ success: true, data, ...(meta ? { meta } : {}) });
}

export function sendPaginated<T>(
  res: Response,
  items: T[],
  pagination: { page: number; pageSize: number; total: number },
  extra?: Record<string, unknown>,
): void {
  res.status(200).json({
    success: true,
    data: items,
    pagination: {
      ...pagination,
      totalPages: Math.max(Math.ceil(pagination.total / pagination.pageSize), 1),
    },
    ...(extra ?? {}),
  });
}

export function requestIp(req: { ip?: string; headers: Record<string, unknown> }): string {
  return req.ip ?? 'unknown';
}

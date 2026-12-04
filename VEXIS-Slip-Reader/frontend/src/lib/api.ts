const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1';
const TOKEN_KEY = 'vexis.session';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const session = {
  get(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token: string): void {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* storage unavailable */
    }
  },
  clear(): void {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable */
    }
  },
};

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error?: { code: string; message: string; details?: unknown };
  pagination?: { page: number; pageSize: number; total: number; totalPages: number };
  meta?: Record<string, unknown>;
}

async function parse<T>(response: Response): Promise<ApiEnvelope<T>> {
  const text = await response.text();
  let payload: unknown;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'เซิร์ฟเวอร์ตอบกลับรูปแบบไม่ถูกต้อง');
  }
  const body = payload as ApiEnvelope<T>;
  if (!response.ok || body.success === false) {
    if (response.status === 401) {
      session.clear();
      window.dispatchEvent(new Event('vexis:unauthorized'));
    }
    throw new ApiError(
      response.status,
      body.error?.code ?? 'REQUEST_FAILED',
      body.error?.message ?? `คำขอล้มเหลว (HTTP ${response.status})`,
      body.error?.details,
    );
  }
  return body;
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = session.get();
  return { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra };
}

export interface PagedResponse<T> extends ApiEnvelope<T[]> {
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  meta?: Record<string, unknown>;
}

/** GET returning a paginated list; `data` stays the item array. */
export async function apiGetList<T>(
  path: string,
  params?: Record<string, string | number | boolean | undefined>,
): Promise<PagedResponse<T>> {
  return (await apiGet<T[]>(path, params)) as PagedResponse<T>;
}

export async function apiGet<T>(
  path: string,
  params?: Record<string, string | number | boolean | undefined>,
): Promise<ApiEnvelope<T>> {
  const query = params
    ? `?${new URLSearchParams(
        Object.entries(params)
          .filter(([, v]) => v !== undefined && v !== '')
          .map(([k, v]) => [k, String(v)]),
      ).toString()}`
    : '';
  const response = await fetch(`${API_BASE}${path}${query}`, {
    headers: authHeaders(),
  });
  return parse<T>(response);
}

export async function apiSend<T>(
  path: string,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body?: unknown,
): Promise<ApiEnvelope<T>> {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: authHeaders(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return parse<T>(response);
}

export async function apiUpload<T>(
  path: string,
  file: File,
  fields: Record<string, string> = {},
): Promise<ApiEnvelope<T>> {
  const form = new FormData();
  form.append('file', file);
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  });
  return parse<T>(response);
}

/** Authenticated file download that preserves the Bearer token. */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const response = await fetch(`${API_BASE}${path}`, { headers: authHeaders() });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new ApiError(response.status, 'DOWNLOAD_FAILED', body.slice(0, 300) || 'ดาวน์โหลดไม่สำเร็จ');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export { API_BASE };

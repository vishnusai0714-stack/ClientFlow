import type { AuthPayload, PaginationMeta } from '../types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Field errors as a path -> message map, when the API sent validation details. */
  get fieldErrors(): Record<string, string> {
    const map: Record<string, string> = {};
    if (Array.isArray(this.details)) {
      for (const item of this.details) {
        if (item && typeof item === 'object' && 'path' in item && 'message' in item) {
          const path = String((item as { path: unknown }).path);
          if (!map[path]) map[path] = String((item as { message: unknown }).message);
        }
      }
    }
    return map;
  }
}

interface ErrorBody {
  success?: false;
  error?: { code?: string; message?: string; details?: unknown };
}

interface SuccessBody<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

// The access token lives in memory only. The refresh token is an httpOnly cookie.
let accessToken: string | null = null;
let refreshInFlight: Promise<AuthPayload | null> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function onSessionExpired(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  skipRefresh?: boolean;
}

async function rawRequest(path: string, options: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  return fetch(path, {
    method: options.method ?? 'GET',
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

async function parseError(res: Response): Promise<ApiError> {
  let code = 'UNKNOWN_ERROR';
  let message = 'Something went wrong. Try again.';
  let details: unknown;
  try {
    const body = (await res.json()) as ErrorBody;
    if (body.error?.code) code = body.error.code;
    if (body.error?.message) message = body.error.message;
    details = body.error?.details;
  } catch {
    // Keep the fallback message when the response is not JSON.
  }
  return new ApiError(res.status, code, message, details);
}

/** Request a new access token with the refresh cookie. Returns null when it fails. */
export function refreshSession(): Promise<AuthPayload | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
        if (!res.ok) {
          accessToken = null;
          return null;
        }
        const body = (await res.json()) as SuccessBody<AuthPayload>;
        accessToken = body.data.accessToken;
        return body.data;
      } catch {
        accessToken = null;
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

async function requestWithMeta<T>(path: string, options: RequestOptions = {}): Promise<SuccessBody<T>> {
  let res = await rawRequest(path, options);

  if (res.status === 401 && !options.skipRefresh) {
    const refreshed = await refreshSession();
    if (refreshed) {
      res = await rawRequest(path, options);
    } else {
      sessionExpiredHandler?.();
    }
  }

  if (!res.ok) {
    throw await parseError(res);
  }

  return (await res.json()) as SuccessBody<T>;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const body = await requestWithMeta<T>(path, options);
  return body.data;
}

export async function apiPage<T>(path: string, options: RequestOptions = {}): Promise<{ items: T[]; meta: PaginationMeta }> {
  const body = await requestWithMeta<T[]>(path, options);
  return {
    items: body.data,
    meta: body.meta ?? { page: 1, pageSize: body.data.length, total: body.data.length, totalPages: 1 },
  };
}

async function rawFormRequest(path: string, method: string, formData: FormData): Promise<Response> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return fetch(path, { method, headers, credentials: 'include', body: formData });
}

/** Upload a multipart form (file + fields) with the same session handling as api(). */
export async function apiUpload<T>(path: string, formData: FormData, method = 'POST'): Promise<T> {
  let res = await rawFormRequest(path, method, formData);
  if (res.status === 401) {
    const refreshed = await refreshSession();
    if (refreshed) res = await rawFormRequest(path, method, formData);
    else sessionExpiredHandler?.();
  }
  if (!res.ok) throw await parseError(res);
  const body = (await res.json()) as SuccessBody<T>;
  return body.data;
}

/** Fetch a protected file (download or preview) as a Blob. */
export async function apiBlob(path: string): Promise<{ blob: Blob; filename: string | null }> {
  const fetchBlob = () =>
    fetch(path, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      credentials: 'include',
    });
  let res = await fetchBlob();
  if (res.status === 401) {
    const refreshed = await refreshSession();
    if (refreshed) res = await fetchBlob();
    else sessionExpiredHandler?.();
  }
  if (!res.ok) throw await parseError(res);
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  let filename: string | null = null;
  if (match?.[1]) {
    try {
      filename = decodeURIComponent(match[1]);
    } catch {
      filename = match[1];
    }
  }
  return { blob: await res.blob(), filename };
}

/** Save a Blob to the user's computer. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Try again.';
}

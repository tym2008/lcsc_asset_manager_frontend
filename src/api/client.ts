const rawBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
export const API_BASE_URL = rawBase.replace(/\/+$/, '');

const TOKEN_KEY = 'lcsc_auth_token';
const TOKEN_EXP_KEY = 'lcsc_auth_exp';

export function getStoredToken(): string {
  try {
    const token = localStorage.getItem(TOKEN_KEY) || '';
    const exp = Number(localStorage.getItem(TOKEN_EXP_KEY) || '0');
    if (token && exp > 0 && exp * 1000 <= Date.now()) {
      clearStoredToken();
      return '';
    }
    return token;
  } catch {
    return '';
  }
}

export function setStoredToken(token: string, expiresAt: number): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(TOKEN_EXP_KEY, String(expiresAt));
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_EXP_KEY);
  } catch {
    // ignore
  }
}

export interface ApiEnvelope<T = unknown> {
  code: number;
  msg: string;
  data: T;
}

export class ApiError extends Error {
  code: number;
  status: number;
  data: unknown;

  constructor(message: string, code = 1, status = 400, data: unknown = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

let onUnauthorizedHandler: ((msg?: string) => void) | null = null;
let onMigrationPendingHandler: (() => void) | null = null;
let onUninstalledHandler: (() => void) | null = null;

export function registerApiHooks(hooks: {
  onUnauthorized?: (msg?: string) => void;
  onMigrationPending?: () => void;
  onUninstalled?: () => void;
}) {
  onUnauthorizedHandler = hooks.onUnauthorized ?? null;
  onMigrationPendingHandler = hooks.onMigrationPending ?? null;
  onUninstalledHandler = hooks.onUninstalled ?? null;
}

export function buildApiUrl(action: string, params?: Record<string, unknown>): string {
  const qs = new URLSearchParams();
  qs.set('action', action);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null || v === '') continue;
      if (Array.isArray(v)) {
        v.forEach((item) => qs.append(`${k}[]`, String(item)));
      } else {
        qs.set(k, String(v));
      }
    }
  }
  const base = API_BASE_URL ? `${API_BASE_URL}/api.php` : '/api.php';
  return `${base}?${qs.toString()}`;
}

export function apiAssetUrl(path: string): string {
  const clean = path.trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  const rel = clean.replace(/^\/+/, '');
  return API_BASE_URL ? `${API_BASE_URL}/${rel}` : `/${rel}`;
}

export function apiThumbUrl(path: string, size = 120): string {
  const clean = path.trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  const token = getStoredToken();
  return buildApiUrl('asset.thumb', { path: clean, size, token: token || undefined });
}

async function request<T = unknown>(
  action: string,
  opts: {
    method?: 'GET' | 'POST';
    params?: Record<string, unknown>;
    body?: unknown;
    isFormData?: boolean;
    skipAuthHooks?: boolean;
  } = {},
): Promise<T> {
  const method = opts.method ?? 'GET';
  const url = buildApiUrl(action, opts.params);
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  const token = getStoredToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let fetchBody: BodyInit | undefined;
  if (method === 'POST') {
    if (opts.isFormData && opts.body instanceof FormData) {
      fetchBody = opts.body;
    } else {
      headers['Content-Type'] = 'application/json';
      fetchBody = JSON.stringify(opts.body ?? {});
    }
  }

  const resp = await fetch(url, {
    method,
    headers,
    body: fetchBody,
  });

  const ct = resp.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new ApiError(`服务器返回非 JSON 响应 (HTTP ${resp.status})`, resp.status, resp.status);
  }

  const json = (await resp.json()) as ApiEnvelope<T> & Record<string, unknown>;

  if (resp.status === 503 && json.data && (json.data as Record<string, unknown>).installed === false) {
    if (!opts.skipAuthHooks && onUninstalledHandler) onUninstalledHandler();
    throw new ApiError(json.msg || '系统尚未安装', 503, 503, json.data);
  }

  if (resp.status === 401 || json.code === 401 || (json.code === 403 && (json.data as Record<string, unknown> | undefined)?.auth === false)) {
    if (!opts.skipAuthHooks && onUnauthorizedHandler) onUnauthorizedHandler(json.msg);
    throw new ApiError(json.msg || '登录已失效', 401, resp.status, json.data);
  }

  if (resp.status === 403 && (json.data as Record<string, unknown> | undefined)?.migration_pending === true) {
    if (!opts.skipAuthHooks && onMigrationPendingHandler) onMigrationPendingHandler();
    throw new ApiError(json.msg || '数据库待迁移', 403, 403, json.data);
  }

  // Scan endpoints return { ok: true/false, ... } flat structure
  if (typeof json.ok === 'boolean' && typeof json.code === 'undefined') {
    if (!json.ok) {
      throw new ApiError(String(json.error || '操作失败'), 1, resp.status, json);
    }
    return json as unknown as T;
  }

  if (json.code !== 0) {
    throw new ApiError(json.msg || '请求失败', json.code, resp.status, json.data);
  }

  return json.data;
}

export function apiGet<T = unknown>(action: string, params?: Record<string, unknown>, skipAuthHooks = false): Promise<T> {
  return request<T>(action, { method: 'GET', params, skipAuthHooks });
}

export function apiPost<T = unknown>(action: string, body?: unknown, params?: Record<string, unknown>, skipAuthHooks = false): Promise<T> {
  return request<T>(action, { method: 'POST', params, body, skipAuthHooks });
}

export function apiUpload<T = unknown>(action: string, formData: FormData, params?: Record<string, unknown>): Promise<T> {
  return request<T>(action, { method: 'POST', params, body: formData, isFormData: true });
}

export async function apiDownload(
  action: string,
  options: {
    method?: 'GET' | 'POST';
    params?: Record<string, unknown>;
    body?: Record<string, unknown>;
    fallbackFilename?: string;
  } = {},
): Promise<void> {
  const method = options.method ?? 'GET';
  const url = buildApiUrl(action, options.params);
  const headers: Record<string, string> = {};
  const token = getStoredToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let fetchBody: BodyInit | undefined;
  if (method === 'POST') {
    headers['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(options.body ?? {});
  }

  const resp = await fetch(url, { method, headers, body: fetchBody });
  const ct = resp.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    const json = (await resp.json()) as ApiEnvelope;
    throw new ApiError(json.msg || '导出失败', json.code ?? 1, resp.status, json.data);
  }
  if (!resp.ok) {
    throw new ApiError(`下载失败 (HTTP ${resp.status})`, resp.status, resp.status);
  }

  const blob = await resp.blob();
  const disp = resp.headers.get('content-disposition') || '';
  const match = disp.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
  const filename = match ? decodeURIComponent(match[1]) : options.fallbackFilename || 'download';

  const a = document.createElement('a');
  const blobUrl = URL.createObjectURL(blob);
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}

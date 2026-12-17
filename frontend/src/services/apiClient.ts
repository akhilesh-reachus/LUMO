const TOKEN_KEY = 'lumo_access_token_v1';
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export interface ApiErrorDetail {
  path: string;
  message: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details: ApiErrorDetail[] | null;

  constructor(
    status: number,
    message: string,
    code = 'API_ERROR',
    details: ApiErrorDetail[] | null = null
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface EnvelopeSuccess<T> {
  success: true;
  data: T;
}

interface EnvelopeError {
  success: false;
  error?: {
    code?: string;
    message?: string;
    details?: ApiErrorDetail[];
  };
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const url = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
  const response = await fetch(url, { ...options, headers });
  const text = await response.text();

  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { success: false, error: { message: text || 'Invalid server response' } };
  }

  if (!response.ok) {
    const errObj = (parsed as EnvelopeError)?.error;
    const legacyErr = (parsed as { error?: unknown })?.error;
    const msg =
      errObj?.message ||
      (typeof legacyErr === 'string' ? legacyErr : '') ||
      `Request failed (${response.status})`;
    const detailSuffix =
      Array.isArray(errObj?.details) && errObj.details.length > 0
        ? `: ${errObj.details.map((d) => d.message).join('; ')}`
        : '';

    throw new ApiError(
      response.status,
      `${msg}${detailSuffix}`,
      errObj?.code || 'API_ERROR',
      errObj?.details || null
    );
  }

  if (
    parsed &&
    typeof parsed === 'object' &&
    'success' in parsed &&
    (parsed as EnvelopeSuccess<T>).success === true &&
    'data' in parsed
  ) {
    return (parsed as EnvelopeSuccess<T>).data;
  }

  return parsed as T;
}

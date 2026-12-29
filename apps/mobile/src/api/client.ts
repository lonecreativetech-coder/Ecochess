import { Platform } from 'react-native';

const DEFAULT_DEV_BASE_URL =
  Platform.OS === 'android'
    ? 'http://10.0.2.2:3000/v1'
    : 'http://localhost:3000/v1';

function resolveApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;

  if (configured) {
    if (!isDev && configured.startsWith('http://')) {
      throw new Error(
        'Production builds require HTTPS for EXPO_PUBLIC_API_URL.',
      );
    }
    return configured;
  }

  if (!isDev) {
    throw new Error(
      'EXPO_PUBLIC_API_URL must be configured for production builds.',
    );
  }
  return DEFAULT_DEV_BASE_URL;
}

export const API_BASE_URL = resolveApiBaseUrl();

export class ApiClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

interface Envelope<T> {
  data: T;
  error: { code: string; message: string } | null;
  meta: Record<string, unknown> | null;
}

let currentAccessToken: string | null = null;
let onRefreshTokenNeeded: (() => Promise<string | null>) | null = null;
let inFlightRefresh: Promise<string | null> | null = null;

export function setApiAccessToken(token: string | null): void {
  currentAccessToken = token;
}

export function getApiAccessToken(): string | null {
  return currentAccessToken;
}

export function setTokenRefresher(
  fn: (() => Promise<string | null>) | null,
): void {
  onRefreshTokenNeeded = fn;
  inFlightRefresh = null;
}

async function runSingleFlightRefresh(): Promise<string | null> {
  if (!onRefreshTokenNeeded) return null;
  if (!inFlightRefresh) {
    inFlightRefresh = onRefreshTokenNeeded().finally(() => {
      inFlightRefresh = null;
    });
  }
  return inFlightRefresh;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    isFormData?: boolean;
    retryOn401?: boolean;
    timeoutMs?: number;
  } = {},
): Promise<Envelope<T>> {
  const {
    method = 'GET',
    body,
    isFormData = false,
    retryOn401 = true,
    timeoutMs = 15000,
  } = options;

  const headers: Record<string, string> = {};
  if (currentAccessToken) {
    headers.Authorization = `Bearer ${currentAccessToken}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      signal: controller.signal,
      body:
        body === undefined
          ? undefined
          : isFormData
            ? (body as FormData)
            : JSON.stringify(body),
    });
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 401 && retryOn401 && onRefreshTokenNeeded) {
    const newToken = await runSingleFlightRefresh();
    if (newToken) {
      return apiRequest<T>(path, { ...options, retryOn401: false });
    }
  }

  const rawText = await response.text();
  let json: Envelope<T> | null = null;
  if (rawText.trim().length > 0) {
    try {
      json = JSON.parse(rawText) as Envelope<T>;
    } catch {
      throw new ApiClientError(
        'INVALID_RESPONSE',
        `Unexpected server response (${response.status}).`,
        response.status,
      );
    }
  }

  if (!response.ok || json?.error) {
    throw new ApiClientError(
      json?.error?.code ?? 'HTTP_ERROR',
      json?.error?.message ?? `Request failed (${response.status})`,
      response.status,
    );
  }

  return json ?? ({ data: undefined as unknown as T, error: null, meta: null });
}

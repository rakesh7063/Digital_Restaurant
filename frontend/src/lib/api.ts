import { z } from 'zod';
import { QueryClient } from '@tanstack/react-query';
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30000 } },
});
export class ApiError extends Error {
  constructor(public status: number) {
    super(
      (
        {
          0: 'Check your connection and try again.',
          400: 'Check the submitted values.',
          401: 'Sign in again to continue.',
          403: 'You do not have permission for this action.',
          409: 'The record changed. Reload before continuing.',
          429: 'Too many requests. Wait a minute before trying again.',
        } as Record<number, string>
      )[status] ??
        'The service could not complete this request. Please try again.',
    );
  }
}
const tokens = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().regex(/^[\w-]{43}$/),
});
type Pair = z.infer<typeof tokens>;
let key = sessionStorage.getItem('platform-session')
  ? 'platform-session'
  : 'staff-session';
function restore() {
  try {
    return tokens.parse(JSON.parse(sessionStorage.getItem(key) ?? 'null'));
  } catch {
    return null;
  }
}
let pair = restore();
let generation = 0;
let explicitExit = false;
let rotating: Promise<void> | undefined;
const listeners = new Set<() => void>();
const credentials = new Set<() => void>();
export const session = {
  identify(roles: string[], epoch: number) {
    if (!pair || generation !== epoch) return;
    const next = roles.includes('SUPER_ADMIN')
      ? 'platform-session'
      : 'staff-session';
    sessionStorage.setItem(next, JSON.stringify(pair));
    sessionStorage.removeItem(
      next === 'platform-session' ? 'staff-session' : 'platform-session',
    );
    key = next;
  },
  staffAuth: () => ({ staffToken: pair?.accessToken }),
  onCredentials: (callback: () => void) => {
    credentials.add(callback);
    return () => {
      credentials.delete(callback);
    };
  },
  snapshot: () => generation,
  active: () => !!pair,
  explicitExit: () => explicitExit,
  subscribe: (callback: () => void) => {
    listeners.add(callback);
    return () => {
      listeners.delete(callback);
    };
  },
};
function persist(value: Pair | null) {
  if (value) sessionStorage.setItem(key, JSON.stringify(value));
  else sessionStorage.removeItem(key);
  pair = value;
  credentials.forEach((update) => update());
}
export function reset(value: Pair | null = null, signedOut = false) {
  explicitExit = signedOut;
  sessionStorage.removeItem('platform-session');
  sessionStorage.removeItem('staff-session');
  key = 'staff-session';
  persist(value);
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith('dining:') || key.startsWith('attempt:'))
      sessionStorage.removeItem(key);
  }
  generation++;
  rotating = undefined;
  cache.clear();
  listeners.forEach((fn) => fn());
}

export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  method: string,
  body?: unknown,
  access?: string,
) {
  const headers = new Headers();
  if (access) headers.set('Authorization', 'Bearer ' + access);
  const ai = path.startsWith('menu/ai/');
  const excel = path.startsWith('menu/excel/') || path === 'menu/ai/workbook';
  if (body && !(body instanceof FormData))
    headers.set('Content-Type', 'application/json');
  const response = await fetch('/api/v1/' + path, {
    method,
    headers,
    cache: 'no-store',
    body: body instanceof FormData ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(ai ? 90000 : excel ? 45000 : 15000),
  }).catch(() => {
    throw new ApiError(0);
  });
  if (!response.ok) {
    const error = new ApiError(response.status);
    if (
      (ai || excel) &&
      [400, 403, 409, 413, 424, 429, 502, 503].includes(response.status)
    ) {
      const detail = await response.json().catch(() => null);
      if (typeof detail?.message === 'string') error.message = detail.message;
    }
    if (path === 'admin/restaurants' && method === 'POST') {
      const data = await response.json().catch(() => null);
      if (
        [
          'This restaurant slug is reserved.',
          'This restaurant slug is already in use.',
          'This owner email is already in use.',
        ].includes(data?.message)
      )
        error.message = data.message;
    }
    throw error;
  }
  const result = schema.safeParse(
    response.status === 204
      ? undefined
      : excel &&
          response.headers
            .get('content-type')
            ?.startsWith(
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            )
        ? await response.blob()
        : path.endsWith('/qr.png') &&
            response.headers.get('content-type')?.startsWith('image/png')
          ? await response.blob()
          : await response.json().catch(() => null),
  );
  if (!result.success) throw new ApiError(502);
  return result.data;
}
export async function login(credentials: { email: string; password: string }) {
  const started = generation;
  const result = await request('auth/login', tokens, 'POST', credentials);
  if (started === generation) reset(result);
}
async function rotate(previous: Pair) {
  try {
    const result = await request('auth/refresh', tokens, 'POST', {
      refreshToken: previous.refreshToken,
    });
    if (previous === pair) persist(result);
  } catch (e) {
    if (
      previous === pair &&
      e instanceof ApiError &&
      [400, 401, 403].includes(e.status)
    )
      reset();
    throw e;
  }
}
export async function staff<T>(
  path: string,
  schema: z.ZodType<T>,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const started = generation;
  for (let attempt = 0; attempt < 2; attempt++) {
    const current = pair;
    if (!current || started !== generation) throw new ApiError(401);
    try {
      const data = await request(
        path,
        schema,
        method,
        body,
        current.accessToken,
      );
      if (started !== generation) throw new ApiError(401);
      return data;
    } catch (e) {
      if (
        started !== generation ||
        !(e instanceof ApiError) ||
        e.status !== 401
      )
        throw e;
      if (attempt) {
        reset();
        throw e;
      }
      if (current === pair) {
        rotating ??= rotate(current).finally(() => {
          if (started === generation) rotating = undefined;
        });
        await rotating;
      }
    }
  }
  throw new ApiError(401);
}
export async function logout() {
  const started = generation;
  try {
    await staff('auth/logout', z.undefined(), 'POST');
  } finally {
    if (started === generation) reset(null, true);
  }
}

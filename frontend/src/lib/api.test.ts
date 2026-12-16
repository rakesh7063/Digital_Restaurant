import { afterEach, it, vi, expect } from 'vitest';
import { z } from 'zod';
import { reset, session, staff, logout, cache } from './api';
const original = { accessToken: 'previous', refreshToken: 'x'.repeat(43) };
const rotated = { accessToken: 'next', refreshToken: 'y'.repeat(43) };
afterEach(() => {
  reset();
  vi.unstubAllGlobals();
});
it('rotates once for simultaneous 401 responses and retries with the new token', async () => {
  reset(original);
  let rotations = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/refresh')) {
      rotations++;
      return Response.json(rotated);
    }
    return new Headers(init.headers).get('Authorization') === 'Bearer next'
      ? Response.json('ok')
      : new Response(null, { status: 401 });
  });
  expect(
    await Promise.all([
      staff('restaurant', z.string()),
      staff('auth/me', z.string()),
    ]),
  ).toEqual(['ok', 'ok']);
  expect(rotations).toBe(1);
});
it('clears cache and storage after refresh rejection', async () => {
  reset(original);
  cache.setQueryData(['tenant', 'secret'], true);
  vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }));
  await expect(staff('auth/me', z.unknown())).rejects.toMatchObject({
    status: 401,
  });
  expect(session.active()).toBe(false);
  expect(cache.getQueryCache().getAll()).toHaveLength(0);
  expect(sessionStorage.getItem('staff-session')).toBeNull();
});
it('never overwrites a new identity with a stale refresh', async () => {
  reset(original);
  let finish!: (r: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.endsWith('/refresh') ? delayed : new Response(null, { status: 401 }),
    ),
  );
  const result = staff('auth/me', z.unknown());
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  cache.setQueryData(['previous'], true);
  reset({ ...original, accessToken: 'other' });
  finish(Response.json(rotated));
  await expect(result).rejects.toMatchObject({ status: 401 });
  expect(JSON.parse(sessionStorage.getItem('staff-session')!).accessToken).toBe(
    'other',
  );
  expect(cache.getQueryCache().getAll()).toHaveLength(0);
});
it.each([403, 409, 429, 500])(
  'does not replay a write after %i',
  async (status) => {
    reset(original);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status })),
    );
    await expect(
      staff('orders', z.unknown(), 'POST', {}),
    ).rejects.toMatchObject({ status });
    expect(fetch).toHaveBeenCalledTimes(1);
  },
);
it('clears the session even if logout fails offline', async () => {
  reset(original);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError()));
  await expect(logout()).rejects.toMatchObject({ status: 0 });
  expect(session.active()).toBe(false);
});

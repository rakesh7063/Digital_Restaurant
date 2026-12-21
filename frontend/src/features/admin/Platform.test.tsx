import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { select, status, type Restaurant } from './api';
import Platform from './Platform';
import { staff, session, reset, ApiError } from '@/lib/api';
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  staff: vi.fn(),
}));
const day = '2026-12-16';
const row: Restaurant = {
  id: crypto.randomUUID(),
  name: 'Garden',
  slug: 'park-road',
  createdAt: '2026-12-01T12:00:00Z',
  enabled: true,
  subscription: 'TRIAL',
  plan: 'Starter',
  trialEnd: day,
  adminVersion: 0,
};
const other: Restaurant = {
  ...row,
  id: crypto.randomUUID(),
  enabled: false,
  name: 'Birch',
  slug: 'station',
  subscription: 'ACTIVE',
  trialEnd: null,
  createdAt: '2026-12-03T12:00:00Z',
};
afterEach(() => {
  cleanup();
  reset();
  vi.clearAllMocks();
});
it('keeps the trial inclusive through its IST end day', () => {
  expect(status(row, day)).toBe('TRIAL');
  expect(status(row, '2026-12-17')).toBe('EXPIRED');
  expect(row.enabled).toBe(true);
});
it('combines slug search and access filters separately from subscription', () => {
  expect(select([row, other], ' PARK ', 'enabled', 'new', day)).toEqual([row]);
  expect(select([row, other], '', 'ACTIVE', 'new', day)).toEqual([other]);
  expect(select([row, other], 'garden', 'suspended', 'new', day)).toEqual([]);
});
it('sorts without changing query cache order', () => {
  const rows = [row, other];
  expect(select(rows, '', '', 'name', day)[0]).toBe(other);
  expect(select(rows, '', '', 'old', day)[0]).toBe(row);
  expect(rows[0]).toBe(row);
});
it('keeps verified platform credentials separate and clears both keys on logout', () => {
  const tokens = { accessToken: 'abc', refreshToken: 'x'.repeat(43) };
  reset(tokens);
  const epoch = session.snapshot();
  session.identify(['SUPER_ADMIN'], epoch);
  expect(sessionStorage.getItem('staff-session')).toBeNull();
  expect(sessionStorage.getItem('platform-session')).toBeTruthy();
  reset();
  expect(sessionStorage.getItem('platform-session')).toBeNull();
  reset(tokens);
  session.identify(['SUPER_ADMIN'], epoch);
  expect(sessionStorage.getItem('platform-session')).toBeNull();
});
function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <Platform scope={['platform', 'actor']} />
    </QueryClientProvider>,
  );
}
it('shows a permission error and no onboarding controls on 403', async () => {
  vi.mocked(staff).mockRejectedValue(new ApiError(403));
  mount();
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('New restaurant')).toBeNull();
});
it('shows the server summary and empty directory', async () => {
  vi.mocked(staff).mockImplementation(async (path) =>
    path.endsWith('summary')
      ? {
          total: 0,
          active: 0,
          trials: 0,
          suspended: 0,
          expired: 0,
          subscribed: 0,
          asOf: day,
        }
      : { items: [], hasMore: false },
  );
  mount();
  await screen.findByText('Create your first restaurant.');
  expect(screen.getByText('Showing 0 of 0')).toBeTruthy();
});

import { QrDestination } from './Tables';
import { it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { qrPreview, series, shift } from './api';
import Owner from './Owner';
import { staff } from '@/lib/api';
vi.mock('@/lib/api', () => ({ staff: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it('fills the seven local calendar dates, including leap day', () => {
  const start = shift('2024-03-01', -6);
  const days = series(start, '2024-03-01', [
    { day: '2024-02-29', amount: '251.25' },
  ]);
  expect(days).toHaveLength(7);
  expect(days[5]).toEqual({
    day: '2024-02-29',
    amount: '251.25',
    value: 251.25,
  });
  expect(days[6].amount).toBe('0.00');
});
it('does not shift a single day at a year boundary', () => {
  expect(series('2026-01-01', '2026-01-01', [])).toEqual([
    { day: '2026-01-01', amount: '0.00', value: 0 },
  ]);
});
function mount(owner: boolean, path = '/owner/staff') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <Owner path={path} scope={['tenant', 'user']} zone="UTC" owner={owner} />
    </QueryClientProvider>,
  );
}
it('never requests settings for a manager', () => {
  mount(false, '/owner/settings');
  expect(staff).not.toHaveBeenCalled();
});
it('shows an empty team and owner creation control', async () => {
  vi.mocked(staff).mockResolvedValue({ items: [], hasMore: false });
  mount(true);
  await screen.findByText('No staff profiles.');
  expect(screen.getByText('Add staff')).toBeTruthy();
});
it('allows managers to edit operational staff', async () => {
  vi.mocked(staff).mockResolvedValue({
    items: [
      {
        id: crypto.randomUUID(),
        roles: ['WAITER'],
        displayName: 'Server',
        email: 'server@example.com',
        active: true,
      },
    ],
    hasMore: false,
  });
  mount(false);
  await screen.findByText('Server');
  expect(screen.getByRole('button', { name: 'Edit Server' })).toBeTruthy();
});
it('offers a retry when menu loading fails', async () => {
  vi.mocked(staff).mockRejectedValue(Error('Disconnected'));
  mount(true, '/owner/menu');
  await screen.findByText('Try again');
  expect(screen.queryByText('Add dish')).toBeNull();
});

it('distinguishes loopback, insecure LAN and HTTPS QR destinations', () => {
  const { rerender } = render(
    <QrDestination origin="https://127.0.0.1:8443" />,
  );
  expect(screen.getByRole('alert').textContent).toContain(
    'only works on this device',
  );
  rerender(<QrDestination origin="http://192.168.1.2:5173" />);
  expect(screen.getByRole('alert').textContent).toContain('Use HTTPS');
  rerender(<QrDestination origin="https://restaurant.example" />);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('https://restaurant.example')).toBeTruthy();
});

it('accepts LAN and loopback QR previews without retaining the raw link', () => {
  const image = 'data:image/png;base64,AA==';
  for (const origin of [
    'http://localhost:5173',
    'https://127.0.0.1:8443',
    'http://192.168.1.5',
  ]) {
    expect(
      qrPreview.parse({ image, url: origin + '/api/v1/dining/scan#secret' }),
    ).toEqual({ image, origin });
  }
  expect(qrPreview.safeParse({ image, url: 'file:///secret' }).success).toBe(
    false,
  );
});

it.each([true, false])(
  'limits Excel tools to owners (owner %s)',
  async (owner) => {
    vi.mocked(staff).mockResolvedValue({ items: [], hasMore: false });
    mount(owner, '/owner/menu');
    await screen.findByText('Add dish');
    for (const name of ['Import Excel', 'Export Excel', 'Download Template'])
      expect(Boolean(screen.queryByRole('button', { name }))).toBe(owner);
  },
);

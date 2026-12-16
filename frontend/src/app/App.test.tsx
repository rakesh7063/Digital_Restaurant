import { afterEach, it, expect, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { cache, reset } from '@/lib/api';
import { App } from './App';
import { allowed, findArea } from './routes';
function visit(path: string) {
  vi.stubGlobal('fetch', vi.fn());
  render(
    <QueryClientProvider client={cache}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  reset();
  vi.unstubAllGlobals();
});
it('guards deep links and validates sign in without sending invalid input', async () => {
  visit('/staff/orders');
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Sign in' }));
  expect(await screen.findByText('Enter a valid email address.')).toBeTruthy();
  expect(screen.getByText('Enter your password.')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Show password' }));
  expect(screen.getByLabelText('Password').getAttribute('type')).toBe('text');
  expect(fetch).not.toHaveBeenCalled();
});
it.each(['/', '/guest/cart', '/guest/orders/abc', '/r/place/table/invalid'])(
  'never queries staff data for %s',
  (path) => {
    reset({ accessToken: 'a', refreshToken: 'b'.repeat(43) });
    visit(path);
    expect(fetch).not.toHaveBeenCalled();
  },
);
it('combines restaurant grants and isolates platform access', () => {
  expect(allowed(['WAITER', 'KITCHEN_STAFF']).map((a) => a.path)).toEqual([
    '/staff/tables',
    '/staff/orders',
    '/kitchen',
  ]);
  expect(
    allowed(['SUPER_ADMIN', 'RESTAURANT_OWNER']).map((a) => a.path),
  ).toEqual(['/admin/restaurants']);
  expect(allowed(['MANAGER'])).not.toContain(findArea('/owner/settings'));
  expect(allowed(['CASHIER'])).toContain(findArea('/staff/billing/abc'));
  expect(findArea('//external.test')).toBeUndefined();
});

import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { draft } from './Demo';
import { Metadata } from './Layout';
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.resetModules();
});
it('encodes customer text only in the email body', () => {
  const data = {
    name: 'Test',
    restaurantName: 'Chai & Co',
    city: 'Pune',
    contact: 'owner@example.com',
    message: 'Hello &cc=another@example.com\n#team',
    consent: true,
  };
  const url = new URL(draft('demo@example.com', data));
  expect(url.pathname).toEqual('demo@example.com');
  expect([...url.searchParams.keys()]).toEqual(['subject', 'body']);
  expect(url.searchParams.get('body')).toContain(data.message);
  expect(url.searchParams.get('body')).toContain(data.restaurantName);
});
it.each(['', 'invalid'])(
  'avoids a broken mail link when configuration is %s',
  async (value) => {
    vi.stubEnv('VITE_DEMO_EMAIL', value);
    const { Contact } = await import('./Layout');
    render(<Contact />);
    expect(screen.getByText(/currently unavailable/)).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  },
);
it.each([
  '/login',
  '/guest/cart',
  '/owner/dashboard',
  '/staff/orders',
  '/admin/restaurants',
  '/r/x/table/secret',
])('excludes %s from indexing', (path) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Metadata />
    </MemoryRouter>,
  );
  expect(
    document.querySelector('meta[name=robots]')?.getAttribute('content'),
  ).toContain('noindex');
  expect(document.title).not.toContain('secret');
});

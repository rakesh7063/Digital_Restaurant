import { Dietary } from '@/components/Dietary';
import { it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { Basket, Catalog, Tracking } from './Components';
import { forget, inr, restore, scan, save } from './api';
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});
it('keeps a rescanned table and drops the old identity and attempt on a different scan', () => {
  sessionStorage.setItem('staff-session', 'separate');
  const code = 'a'.repeat(43);
  scan(code);
  const visit = restore()!;
  const active = {
    token: 'c'.repeat(43),
    restaurantName: 'Demo',
    tableName: 'Window',
    tableId: crypto.randomUUID(),
    restaurantId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    expiresAt: new Date().toISOString(),
  };
  save({ ...visit, active });
  sessionStorage.setItem('attempt:' + active.sessionId, 'pending');
  scan(code);
  expect(restore()?.active).toEqual(active);
  scan('b'.repeat(43));
  expect(restore()?.scope).not.toBe(visit.scope);
  expect(restore()?.active).toBeUndefined();
  expect(sessionStorage.getItem('attempt:' + active.sessionId)).toBeNull();
  forget();
  expect(sessionStorage.getItem('staff-session')).toBe('separate');
});
it('rejects malformed QR codes', () => {
  expect(scan('invalid')).toBe(false);
  expect(restore()).toBeNull();
});
it('preserves all decimal digits for INR display', () => {
  expect(inr('9999999999999999.99')).toBe('₹9,99,99,99,99,99,99,999.99');
  expect(inr('125.50')).toBe('₹125.50');
});
it('searches descriptions and prevents sold-out additions', async () => {
  const adjust = vi.fn();
  render(
    <Catalog
      adjust={adjust}
      menu={{
        restaurantName: 'Café',
        tableName: '1',
        available: true,
        categories: [
          {
            name: 'Drinks',
            id: '1',
            items: [
              {
                name: 'Tea',
                price: '20.00',
                available: true,
                id: '2',
                description: 'Ginger',
              },
              { name: 'Coffee', price: '45.00', available: false, id: '3' },
            ],
          },
        ],
      }}
    />,
  );
  expect(screen.queryByRole('button', { name: 'Add Coffee' })).toBeNull();
  const user = userEvent.setup();
  await user.type(screen.getByRole('searchbox'), 'ginger');
  expect(screen.queryByText('Coffee')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Add Tea' }));
  expect(adjust).toHaveBeenCalledWith('2', 1);
});
it('blocks sold-out checkout but allows removal', async () => {
  const adjust = vi.fn();
  const place = vi.fn();
  render(
    <Basket
      cart={{
        items: [
          {
            menuItemId: '1',
            name: 'Tea',
            quantity: 1,
            unitPrice: '20.00',
            lineTotal: '0.00',
            available: false,
          },
        ],
        count: 1,
        quote: 'q',
        subtotal: '0.00',
      }}
      adjust={adjust}
      place={place}
      retry={false}
    />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByText('Place order'));
  expect(place).not.toHaveBeenCalled();
  await user.click(screen.getByText('Remove'));
  expect(adjust).toHaveBeenCalledWith('1', 0);
});
it('shows rejection without a misleading preparation timeline', () => {
  render(
    <Tracking
      order={{
        id: '1',
        sessionId: '2',
        status: 'REJECTED',
        items: [],
        total: '20.00',
        number: '42',
      }}
    />,
  );
  expect(screen.getByText('Declined')).toBeTruthy();
  expect(screen.queryByText('Preparing')).toBeNull();
});

it('preserves the original note when retrying after a lost response', () => {
  render(
    <Basket
      cart={{ items: [], count: 0, subtotal: '0.00' }}
      adjust={vi.fn()}
      place={vi.fn()}
      notes="Less spicy"
      onNotes={vi.fn()}
      retry
    />,
  );
  const field = screen.getByRole('textbox', {
    name: 'Kitchen notes (optional)',
  }) as HTMLTextAreaElement;
  expect(field.readOnly).toBe(true);
  expect(field.value).toBe('Less spicy');
  expect(field.maxLength).toBe(300);
  expect(screen.queryByText('Subtotal')).toBeNull();
});

it('distinguishes vegetarian, non-vegetarian and unclassified dishes without relying on color', () => {
  const { rerender } = render(<Dietary value="VEGETARIAN" />);
  expect(screen.getByText('Vegetarian')).toBeTruthy();
  rerender(<Dietary value="NON_VEGETARIAN" />);
  expect(screen.getByText('Non-vegetarian')).toBeTruthy();
  rerender(<Dietary />);
  expect(screen.getByText('Diet not specified')).toBeTruthy();
});

it('prices selected sizes and extras exactly and keeps each quantity distinct', async () => {
  const adjust = vi.fn();
  render(
    <Catalog
      adjust={adjust}
      cart={{
        subtotal: '99.90',
        count: 1,
        items: [
          {
            lineId: 'line',
            menuItemId: 'dish',
            name: 'Pizza / Small',
            size: 'Small',
            extras: [],
            unitPrice: '99.90',
            lineTotal: '99.90',
            quantity: 1,
            available: true,
          },
        ],
      }}
      menu={{
        restaurantName: 'Cafe',
        tableName: '1',
        available: true,
        categories: [
          {
            name: 'Lunch',
            id: 'cat',
            items: [
              {
                id: 'dish',
                name: 'Pizza',
                price: '99.90',
                available: true,
                sizes: [
                  { name: 'Small', price: '0.00' },
                  { name: 'Medium', price: '10.15' },
                ],
                extras: [{ name: 'Cheese', price: '0.10' }],
              },
            ],
          },
        ],
      }}
    />,
  );
  const user = userEvent.setup();
  expect(
    screen.getByRole('button', { name: 'Increase Pizza Small' }),
  ).toBeTruthy();
  await user.click(screen.getByText('Medium'));
  await user.click(screen.getByText('Cheese'));
  expect(screen.getByText(/110[.]15/)).toBeTruthy();
  await user.click(
    screen.getByRole('button', { name: 'Add Pizza Medium Cheese' }),
  );
  expect(adjust).toHaveBeenCalledWith('dish', 1, {
    size: 'Medium',
    extras: ['Cheese'],
    lineId: undefined,
  });
});

import { parseMenu } from './parseMenu';
import { useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { DishImage, ScanMenu, type ScanRow } from './MenuAI';
import { staff } from '@/lib/api';
vi.mock('@/lib/api', () => ({ staff: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it('keeps existing dishes and the first scanned match, with undo and editable fields', async () => {
  const user = userEvent.setup();
  const seed: ScanRow = {
    name: 'Coffee',
    category: 'Drinks',
    description: '',
    dietary: 'UNKNOWN',
    price: '30',
  };
  const preview = vi.fn();
  function Editor() {
    const [rows, setRows] = useState([
      seed,
      { ...seed, name: 'Hot Tea', price: '' },
      { ...seed, name: ' hot   TEA ' },
      { ...seed, category: 'Breakfast' },
    ]);
    return (
      <ScanMenu
        rows={rows}
        setRows={setRows}
        existing={[{ name: 'Coffee', category: ' drinks ' }]}
        busy={false}
        run={async (fn) => fn()}
        preview={preview}
      />
    );
  }
  render(<Editor />);
  const resolve = () =>
    user.click(screen.getByRole('button', { name: 'Resolve duplicates (2)' }));
  await resolve();
  expect(screen.getAllByLabelText('Dish')).toHaveLength(2);
  await user.click(screen.getByText('Undo removal'));
  expect(screen.getAllByLabelText('Dish')).toHaveLength(4);
  await resolve();
  await user.click(screen.getByText('Preview import'));
  expect(preview).not.toHaveBeenCalled();
  await user.type(screen.getAllByLabelText('Price (₹)')[0], '45');
  await user.click(screen.getByText('Preview import'));
  expect(preview).toHaveBeenCalledOnce();
});
it('preserves existing dish photos without offering generation', () => {
  render(<DishImage initial="/api/v1/menu/photos/abc" />);
  expect(screen.getByRole('img').getAttribute('src')).toBe(
    '/api/v1/menu/photos/abc',
  );
  expect(screen.queryByText('Generate dish image')).toBeNull();
  expect(staff).not.toHaveBeenCalled();
});
it('reads headings, prices and explicit diet labels without guessing', () => {
  const rows = parseMenu(
    'Breakfast\n1. Masala Dosa (Veg) ... Rs. 125.50\nEgg Roll [Non-Veg] ₹80\nDrinks\nCoffee 45/-',
  );
  expect(rows.map((d) => [d.category, d.name, d.price, d.dietary])).toEqual([
    ['Breakfast', 'Masala Dosa', '125.50', 'VEGETARIAN'],
    ['Breakfast', 'Egg Roll', '80', 'NON_VEGETARIAN'],
    ['Drinks', 'Coffee', '45', 'UNKNOWN'],
  ]);
});
it('reads regional digits and leaves multiple prices for review', () => {
  expect(
    parseMenu('चाय २५\nকফি৪৫\nPizza 80 / 100').map((d) => d.price),
  ).toEqual(['25', '45', '']);
});

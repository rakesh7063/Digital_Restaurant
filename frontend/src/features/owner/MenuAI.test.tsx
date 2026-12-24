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

it('appends selections, protects the first three pages and permits re-selection after removal', async () => {
  const user = userEvent.setup();
  const photo = (name: string) =>
    new File(['photo'], name, { type: 'image/jpeg' });
  const a = photo('one.jpg'),
    b = photo('two.jpg'),
    c = photo('three.jpg');
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  try {
    render(
      <ScanMenu
        rows={[]}
        setRows={vi.fn()}
        busy={false}
        run={async (fn) => fn()}
        preview={vi.fn()}
        existing={[]}
      />,
    );
    const add = (f: File | File[]) =>
      user.upload(screen.getByLabelText('Menu photos'), f);
    await add(a);
    await add(b);
    await add(b);
    expect(screen.getByRole('alert').textContent).toContain('already selected');
    await add([c, photo('four.jpg')]);
    const names = () =>
      screen.getAllByRole('img').map((img) => img.getAttribute('alt'));
    expect(names()).toEqual(['one.jpg', 'two.jpg', 'three.jpg']);
    await user.click(screen.getByLabelText('Preview page 2'));
    expect(screen.getAllByAltText('two.jpg')).toHaveLength(2);
    await user.click(screen.getByLabelText('Remove page 2'));
    await add(b);
    expect(names()).toEqual(['one.jpg', 'three.jpg', 'two.jpg']);
  } finally {
    cleanup();
    vi.restoreAllMocks();
  }
});

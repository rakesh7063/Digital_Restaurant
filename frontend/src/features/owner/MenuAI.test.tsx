import * as scanner from './scanPages';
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

it('keeps incomplete rows and descriptions out of category headings', () => {
  const rows = parseMenu(
    'Starters\nDosa 40\nServed with chutney\nTea\nSoup ₹??\nIdli 35',
  );
  expect(rows.map((r) => [r.name, r.price])).toEqual([
    ['Dosa', '40'],
    ['Tea', ''],
    ['Soup ₹??', ''],
    ['Idli', '35'],
  ]);
  expect(rows[0].description).toBe('Served with chutney');
  expect(rows.every((r) => r.category === 'Starters')).toBe(true);
});
it('normalizes Indian grouping and regional price suffixes without guessing malformed prices', () => {
  expect(
    parseMenu(
      'চা ২৫.৫০ টাকা\nचाय ४० रुपये\nMeals ₹1,25,000.50\nIdli 1,2\nParatha ₹৪৫/-',
    ).map((r) => r.price),
  ).toEqual(['25.50', '40', '125000.50', '', '45']);
});
it('pairs explicit size labels only and holds ambiguous prices for review', () => {
  const rows = parseMenu(
    'Pizza Small ₹100 Large ₹180\nSoup 30 60\nHalf / Full\nRice 80/140\nDal 50',
  );
  expect(rows[0].sizes).toEqual([
    { name: 'Small', price: '100' },
    { name: 'Large', price: '180' },
  ]);
  expect(rows[2].sizes).toEqual([
    { name: 'Half', price: '80' },
    { name: 'Full', price: '140' },
  ]);
  expect(rows.map((r) => r.price)).toEqual(['100', '', '80', '']);
});

it('preserves a missing price between categories and declines incomplete size pairs', () => {
  const rows = parseMenu(
    'Starters\nPizza\nJuice Small/Large 40\nSnack 50/\nSoup 100/200\nTea - Rs. 20',
  );
  expect(rows.map((r) => r.price)).toEqual(['', '', '', '', '20']);
});

it('discloses external processing and blocks workbook preview until missing pages are checked', async () => {
  const user = userEvent.setup();
  const preview = vi.fn();
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(scanner, 'scanPages').mockResolvedValue({
    rows: [
      {
        name: 'Tea',
        price: '20',
        category: 'Drinks',
        description: '',
        dietary: 'UNKNOWN',
      },
    ],
    online: [],
    text: 'Tea 20',
    warning: 'Check page 2. Some dishes may be missing.',
  });
  function Editor() {
    const [rows, setRows] = useState<ScanRow[]>([]);
    return (
      <ScanMenu
        rows={rows}
        setRows={setRows}
        existing={[]}
        busy={false}
        run={async (fn) => fn()}
        preview={preview}
      />
    );
  }
  try {
    render(<Editor />);
    await user.upload(
      screen.getByLabelText('Menu photos'),
      ['one', 'two'].map(
        (name) => new File(['x'], name + '.png', { type: 'image/png' }),
      ),
    );
    expect(screen.getByText(/external scanning service/)).toBeTruthy();
    await user.click(screen.getByText('Scan & preview'));
    await user.click(screen.getByText('Preview import'));
    expect(preview).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText(/checked the affected pages/));
    await user.click(screen.getByText('Preview import'));
    expect(preview).toHaveBeenCalledOnce();
  } finally {
    cleanup();
    vi.restoreAllMocks();
  }
});

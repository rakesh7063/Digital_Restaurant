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
it('generates from current dish details and lets the owner restore the original before saving', async () => {
  const user = userEvent.setup();
  const original = 'https://example.org/tea.jpg';
  vi.mocked(staff).mockResolvedValue({
    imageUrl: '/api/v1/menu/photos/abc',
    preview: 'data:image/webp;base64,AA==',
  });
  render(
    <form>
      <input name="name" defaultValue="Tea" />
      <input name="description" defaultValue="Hot" />
      <DishImage initial={original} owner />
    </form>,
  );
  await user.click(screen.getByText('Generate dish image'));
  expect(staff).toHaveBeenCalledWith(
    'menu/ai/image',
    expect.anything(),
    'POST',
    { name: 'Tea', description: 'Hot' },
  );
  await user.click(await screen.findByText('Restore original'));
  expect(screen.getByDisplayValue(original)).toBeTruthy();
});

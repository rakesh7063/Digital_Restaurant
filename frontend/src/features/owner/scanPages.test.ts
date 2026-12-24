import { it, expect, vi, beforeEach } from 'vitest';
import { readPages } from './localScan';
import { staff } from '@/lib/api';
import { scanPages } from './scanPages';
vi.mock('./localScan', () => ({ readPages: vi.fn() }));
vi.mock('@/lib/api', () => ({ staff: vi.fn() }));
const photo = new File(['image'], 'menu.jpg', { type: 'image/jpeg' });
const run = (files = [photo]) =>
  scanPages(files, 'eng', vi.fn(), async () => photo);
const tea = {
  name: 'Tea',
  category: 'Drinks',
  price: '20',
  description: '',
  dietary: 'UNKNOWN',
};
beforeEach(() => vi.resetAllMocks());
it('keeps readable pages local even without a category', async () => {
  vi.mocked(readPages).mockResolvedValue(['Tea 20']);
  expect((await run()).rows[0].name).toBe('Tea');
  expect(staff).not.toHaveBeenCalled();
});
it('uses one fallback for blank and unpriced pages and preserves the good page', async () => {
  vi.mocked(readPages).mockResolvedValue(['Breakfast\nDosa 125', '', 'Coffee']);
  vi.mocked(staff).mockResolvedValue({ dishes: [tea] });
  const result = await run([photo, photo, photo]);
  expect(result.rows.map((d) => d.name)).toEqual(['Dosa', 'Tea']);
  expect(staff).toHaveBeenCalledTimes(1);
  const body = vi.mocked(staff).mock.calls[0][3] as FormData;
  expect(body.getAll('photos').map((f) => (f as File).name)).toEqual([
    'page-2.jpg',
    'page-3.jpg',
  ]);
});
it('falls back when the scanner cannot initialize', async () => {
  vi.mocked(readPages).mockRejectedValue(Error('unavailable'));
  vi.mocked(staff).mockResolvedValue({ dishes: [tea] });
  expect((await run()).rows).toEqual([tea]);
});
it('retains usable rows and reports failed pages without leaking vendor errors or retrying', async () => {
  vi.mocked(readPages).mockResolvedValue(['Breakfast\nIdli 30', 'Unreadable']);
  vi.mocked(staff).mockRejectedValue(Error('OpenRouter credits'));
  const result = await run([photo, photo]);
  expect(result.rows[0].name).toBe('Idli');
  expect(result.warning).toContain('page 2');
  expect(result.warning).not.toContain('OpenRouter');
  expect(staff).toHaveBeenCalledTimes(1);
});
it('rejects invalid file types before either scanner', async () => {
  await expect(run([new File(['bad'], 'menu.pdf')])).rejects.toThrow();
  expect(readPages).not.toHaveBeenCalled();
  expect(staff).not.toHaveBeenCalled();
});

it('replaces partial columns and uncertain results without dropping sample rows', async () => {
  vi.mocked(readPages).mockImplementation(
    async (_files, _lang, _progress, _prepare, uncertain) => {
      uncertain?.(1);
      return ['Tea 20 Coffee 40', 'Mistake 55'];
    },
  );
  const sample = { ...tea, name: 'Lorem ipsum', price: '2.10' };
  vi.mocked(staff).mockResolvedValue({ dishes: [tea, sample, sample] });
  const result = await run([photo, photo]);
  expect(
    (vi.mocked(staff).mock.calls[0][3] as FormData).getAll('photos'),
  ).toHaveLength(2);
  expect(result.rows.map((r) => [r.name, r.price])).toEqual([
    ['Tea', '20'],
    ['', '2.10'],
    ['', '2.10'],
  ]);
  expect(result.warning).toContain('dish names');
});

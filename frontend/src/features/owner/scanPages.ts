import { z } from 'zod';
import { staff } from '@/lib/api';
import { parseMenu } from './parseMenu';
import type { ScanRow } from './MenuAI';

const onlineResult = z.object({
  dishes: z
    .array(
      z.object({
        name: z.string(),
        category: z.string(),
        price: z.string(),
        description: z.string(),
        dietary: z.enum(['UNKNOWN', 'VEGETARIAN', 'NON_VEGETARIAN']),
      }),
    )
    .min(1)
    .max(500),
});

export async function scanPages(
  files: File[],
  language: 'eng' | 'hin' | 'ben',
  progress: (message: string) => void,
  resize: (file: File, online?: boolean) => Promise<Blob>,
) {
  if (
    !files.length ||
    files.length > 3 ||
    files.some(
      (f) =>
        !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) ||
        !f.size ||
        f.size > 12000000,
    )
  )
    throw Error(
      'Choose up to three JPEG, WebP or PNG photos, up to 12 MB each.',
    );
  const unclear = new Set<number>();
  let pages: string[];
  try {
    const { readPages } = await import('./localScan');
    pages = await readPages(files, language, progress, resize, (i) =>
      unclear.add(i),
    );
  } catch {
    pages = files.map(() => '');
  }
  const local = pages.map(parseMenu);
  const failed = files
    .map((_, i) => i)
    .filter((i) => {
      const lines = pages[i].split(/\n/).filter((line) => line.trim());
      const valid = local[i].filter((d) => d.name && Number(d.price) > 0);
      // Single-block OCR can join columns or retain just one price on a poster.
      return (
        unclear.has(i) ||
        !valid.length ||
        valid.length < local[i].length ||
        lines.length > valid.length * 3 ||
        lines.some((line) =>
          /\d+(?:[.,]\d+)?\s+[^\d]*\p{L}.*\d|[$€£]|lorem ipsum/iu.test(line),
        )
      );
    });
  let online: ScanRow[] = [];
  let warning = '';
  if (failed.length) {
    progress('Reading unclear pages…');
    try {
      const form = new FormData();
      let bytes = 0;
      for (const i of failed) {
        const photo = await resize(files[i], true);
        bytes += photo.size;
        if (bytes > 2500000) throw Error();
        form.append('photos', photo, 'page-' + (i + 1) + '.jpg');
      }
      online = (await staff('menu/ai/scan', onlineResult, 'POST', form)).dishes;
    } catch {
      warning =
        'Could not read ' +
        (failed.length === 1 ? 'page ' : 'pages ') +
        failed.map((i) => i + 1).join(', ') +
        '. Try a clearer photo or add missing dishes.';
    }
  }
  if (online.some((d) => /^lorem\s+ipsum[. ]*$/i.test(d.name))) {
    online = online.map((d) =>
      /^lorem\s+ipsum[. ]*$/i.test(d.name) ? { ...d, name: '' } : d,
    );
    warning = 'Enter dish names for the sample items and check prices in ₹.';
  }
  // Keep each successful local page. Never include a replaced page twice.
  const keep = (_: unknown, i: number) => !online.length || !failed.includes(i);
  return {
    rows: [...local.filter(keep).flat(), ...online],
    text: pages.filter(keep).join('\n\n').trim(),
    online,
    warning,
  };
}

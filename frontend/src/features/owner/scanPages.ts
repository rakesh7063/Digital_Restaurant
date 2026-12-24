import { z } from 'zod';
import { staff } from '@/lib/api';
import { parseMenu } from './parseMenu';
import type { ScanRow } from './MenuAI';

const onlineResult = z.object({
  incompletePages: z.array(z.number().int().min(1).max(3)),
  dishes: z
    .array(
      z.object({
        sourcePage: z.number().int().min(1).max(3),
        sizes: z
          .array(z.object({ name: z.string(), price: z.string() }))
          .max(5)
          .optional(),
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
  const online: ScanRow[] = [];
  const review = new Set<number>();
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
      const response = onlineResult.parse(
        await staff('menu/ai/scan', onlineResult, 'POST', form),
      );
      if (response.dishes.some((d) => d.sourcePage > failed.length))
        throw Error();
      for (const [offset, index] of failed.entries()) {
        const matches = response.dishes
          .filter((d) => d.sourcePage === offset + 1)
          .map((d) => ({ ...d, sourcePage: index + 1 }));
        if (!matches.length || response.incompletePages.includes(offset + 1))
          review.add(index + 1);
        online.push(...matches);
      }
    } catch {
      warning =
        'Could not read ' +
        (failed.length === 1 ? 'page ' : 'pages ') +
        failed.map((i) => i + 1).join(', ') +
        '. Try a clearer photo or add missing dishes.';
    }
  }

  const rows = local.flatMap((list, i): ScanRow[] => {
    const external = online.filter((row) => row.sourcePage === i + 1);
    if (!external.length) return list.map((d) => ({ ...d, sourcePage: i + 1 }));
    const used = new Set<number>();
    for (const d of list) {
      const match = external.findIndex(
        (r, j) =>
          !used.has(j) &&
          r.name.toLowerCase() === d.name.toLowerCase() &&
          (!d.category ||
            r.category.toLowerCase() === d.category.toLowerCase()) &&
          Number(r.price) === Number(d.price) &&
          !!d.price &&
          (!d.sizes?.length ||
            JSON.stringify(r.sizes) === JSON.stringify(d.sizes)),
      );
      if (match >= 0) {
        const matched = external[match];
        if (!matched.description) matched.description = d.description;
        if (matched.dietary === 'UNKNOWN') matched.dietary = d.dietary;
        else if (d.dietary !== 'UNKNOWN' && matched.dietary !== d.dietary) {
          matched.dietary = 'UNKNOWN';
          review.add(i + 1);
        }
        used.add(match);
        continue;
      }
      review.add(i + 1);
      external.push({ ...d, sourcePage: i + 1 });
      used.add(external.length - 1);
    }
    return external;
  });
  if (review.size)
    warning +=
      ' Check page ' +
      [...review].join(', ') +
      '. Some dishes may be missing or prices may differ. Compare with the original before importing.';
  if (rows.some((d) => /^lorem\s+ipsum[. ]*$/i.test(d.name))) {
    for (const d of rows) if (/^lorem\s+ipsum[. ]*$/i.test(d.name)) d.name = '';
    warning += ' Enter dish names for the sample items and check prices in ₹.';
  }
  if (rows.some((d) => !d.price))
    warning += ' Missing or ambiguous prices need review.';
  return {
    rows,
    text: pages.join('\n\n').trim(),
    online,
    warning: warning.trim(),
  };
}

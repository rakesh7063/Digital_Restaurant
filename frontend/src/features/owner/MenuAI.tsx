import { parseMenu } from './parseMenu';
import { useState, useEffect } from 'react';
import { ScanLine } from 'lucide-react';
import { z } from 'zod';
import { Button, Input } from '@/components/ui';
import { staff } from '@/lib/api';
import { Field, selectStyle, urlProps } from './shared';

const result = z.object({
  dishes: z.array(
    z.object({
      category: z.string(),
      name: z.string(),
      description: z.string(),
      price: z.string(),
      dietary: z.enum(['UNKNOWN', 'VEGETARIAN', 'NON_VEGETARIAN']),
    }),
  ),
});
export type ScanRow = z.infer<typeof result>['dishes'][number];
const normal = (text: string) =>
  text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
type Identity = { category: string; name: string };
export function duplicates(rows: Identity[], existing: Identity[]) {
  const key = (d: Identity) =>
    JSON.stringify([normal(d.category), normal(d.name)]);
  const seen = new Map(existing.map((d) => [key(d), 'Already on menu']));
  return rows.map((d, i) => {
    if (!normal(d.name) || !normal(d.category)) return '';
    const prior = seen.get(key(d));
    if (!prior) seen.set(key(d), 'Duplicate of row ' + (i + 1));
    return prior ?? '';
  });
}
async function resize(file: File, local = false) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 12000000
  )
    throw Error('Choose JPEG, WebP or PNG files up to 12 MB each.');
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (local) ctx.filter = 'grayscale(1) contrast(1.25)';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error('Could not process photo.'))),
      local ? 'image/png' : 'image/jpeg',
      0.82,
    ),
  );
}
function OriginalPage({ file }: { file: File }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? (
    <img className="w-full rounded-lg" src={src} alt={file.name} />
  ) : null;
}
export function ScanMenu({
  rows,
  setRows,
  existing,
  busy,
  run,
  preview,
}: {
  rows: ScanRow[];
  setRows: (rows: ScanRow[]) => void;
  existing: Identity[];
  busy: boolean;
  run: (fn: () => Promise<void>) => Promise<void>;
  preview: () => void;
}) {
  const [paid, setPaid] = useState(false);
  const [language, choose] = useState<'eng' | 'hin' | 'ben'>('eng');
  const [status, progress] = useState('');
  const [text, transcript] = useState('');
  const [originals, keep] = useState<File[]>([]);
  const [files, select] = useState<File[]>([]);
  const [undo, remember] = useState<ScanRow[]>([]);
  const flags = duplicates(rows, existing);
  const count = flags.filter(Boolean).length;
  const invalid = rows.some(
    (d) =>
      !d.name.trim() ||
      !d.category.trim() ||
      !/^(?!0(?:\.0{1,2})?$)(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(d.price),
  );
  const update = (i: number, patch: Partial<ScanRow>) => {
    remember([]);
    setRows(rows.map((r, j) => (i === j ? { ...r, ...patch } : r)));
  };
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className="rounded-2xl bg-teal-50 p-4 text-sm text-teal-950">
        <ScanLine className="mb-2" />
        <strong>Free menu scanner</strong>
        <p className="mt-1">
          Choose up to three clear, single-column menu pages. Place each price
          at the end of its dish line.
        </p>
        <label className="mt-3 flex items-center gap-2">
          <input
            type="checkbox"
            checked={paid}
            onChange={(e) => setPaid(e.target.checked)}
          />
          Use paid OpenRouter scanning
        </label>
        {paid ? (
          <p className="mt-2 font-semibold text-amber-900">
            Photos will be sent to OpenAI via OpenRouter and may cost credits.
            Remove private details.
          </p>
        ) : (
          <>
            <p className="my-2">
              Photos stay on this device. No API key or credits needed. Only
              menu rows are sent for import.
            </p>
            <label className="grid gap-1">
              Menu language
              <select
                className={selectStyle}
                value={language}
                onChange={(e) => choose(e.target.value as typeof language)}
              >
                <option value="eng">English</option>
                <option value="hin">Hindi + English</option>
                <option value="ben">Bengali + English</option>
              </select>
            </label>
          </>
        )}
      </div>
      <label className="grid gap-2 font-semibold">
        Menu photos
        <Input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(e) => select(Array.from(e.target.files ?? []))}
        />
      </label>
      {files.length > 3 && <p role="alert">Choose up to three photos.</p>}
      <Button
        disabled={!files.length || files.length > 3}
        onClick={() =>
          run(async () => {
            if (!paid) {
              try {
                const { readPages } = await import('./localScan');
                const raw = await readPages(files, language, progress, (f) =>
                  resize(f, true),
                );
                if (!raw)
                  throw Error(
                    'No readable text. Try a brighter, closer photo.',
                  );
                const parsed = parseMenu(raw);
                keep(files);
                transcript(raw);
                setRows(parsed);
                remember([]);
                return;
              } finally {
                progress('');
              }
            }
            const form = new FormData();
            let size = 0;
            for (const f of files) {
              const photo = await resize(f);
              size += photo.size;
              form.append('photos', photo, 'page.jpg');
            }
            if (size > 2500000)
              throw Error('Photos are too large together. Try fewer pages.');
            const data = await staff('menu/ai/scan', result, 'POST', form);
            keep(files);
            transcript('');
            setRows(data.dishes);
            remember([]);
          })
        }
      >
        {paid
          ? 'Scan with OpenRouter (paid)'
          : rows.length
            ? 'Replace scan'
            : 'Scan & preview'}
      </Button>
      {busy && <p role="status">{status || 'Preparing your preview…'}</p>}
      {!!originals.length && (
        <details>
          <summary className="cursor-pointer font-medium">
            Compare with original photos
          </summary>
          {originals.map((file, i) => (
            <OriginalPage key={i} file={file} />
          ))}
        </details>
      )}
      {originals.length > 0 && (
        <details open={rows.length === 0}>
          <summary className="cursor-pointer font-medium">
            Check extracted text
          </summary>
          <p className="text-sm">
            Compare every line. Unpriced lines can be mistaken for headings. Put
            a category on its own line, then a dish and price, for example
            Masala Dosa 125.
          </p>
          <textarea
            aria-label="Extracted text"
            className="mt-2 w-full rounded-xl border p-3"
            rows={7}
            value={text}
            onChange={(e) => transcript(e.target.value)}
          />
          <Button
            variant="outline"
            onClick={() => {
              remember(rows);
              setRows(parseMenu(text));
            }}
          >
            Rebuild rows from text
          </Button>
        </details>
      )}
      {text && !rows.length && (
        <p role="alert">
          No rows selected. Check the extracted text or add a row.
        </p>
      )}
      {(text || rows.length > 0) && (
        <Button
          variant="outline"
          onClick={() => {
            remember([]);
            setRows([
              ...rows,
              {
                name: '',
                category: rows.at(-1)?.category ?? '',
                description: '',
                price: '',
                dietary: 'UNKNOWN',
              },
            ]);
          }}
        >
          Add missed dish
        </Button>
      )}
      {undo.length > 0 && (
        <Button
          variant="outline"
          onClick={() => {
            setRows(undo);
            remember([]);
          }}
        >
          Undo removal
        </Button>
      )}
      {!!rows.length && (
        <>
          <p className="font-semibold">
            {rows.length} rows · {count} duplicates
          </p>
          <p className="text-sm">
            Check every price and diet label against the original. Scanning can
            miss digits. New dishes will be available to order once confirmed.
          </p>
          {count > 0 && (
            <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm">
              Keep existing dishes and the first scanned copy in each category.
              Edit a name to keep a different size.
              <Button
                variant="outline"
                onClick={() => {
                  remember(rows);
                  setRows(rows.filter((_, i) => !flags[i]));
                }}
              >
                Resolve duplicates ({count})
              </Button>
            </div>
          )}
          <div className="max-h-[44dvh] space-y-3 overflow-auto">
            {rows.map((r, i) => (
              <article key={i} className="grid gap-2 rounded-xl border p-3">
                <div className="flex flex-wrap items-center justify-between">
                  <strong>Row {i + 1}</strong>
                  <span className="text-amber-800">{flags[i]}</span>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      remember(rows);
                      setRows(rows.filter((_, n) => n !== i));
                    }}
                  >
                    Remove
                  </Button>
                </div>
                <Field
                  label="Dish"
                  value={r.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
                <Field
                  label="Category"
                  value={r.category}
                  onChange={(e) => update(i, { category: e.target.value })}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Field
                    label="Price (₹)"
                    inputMode="decimal"
                    value={r.price}
                    onChange={(e) => update(i, { price: e.target.value })}
                  />
                  <label className="grid gap-2">
                    Diet
                    <select
                      className={selectStyle}
                      value={r.dietary}
                      onChange={(e) =>
                        update(i, {
                          dietary: e.target.value as ScanRow['dietary'],
                        })
                      }
                    >
                      <option value="UNKNOWN">Unknown</option>
                      <option value="VEGETARIAN">Veg</option>
                      <option value="NON_VEGETARIAN">Non-veg</option>
                    </select>
                  </label>
                </div>
                <Field
                  label="Description"
                  required={false}
                  maxLength={500}
                  value={r.description}
                  onChange={(e) => update(i, { description: e.target.value })}
                />
              </article>
            ))}
          </div>
          {rows.length > 500 && (
            <p role="alert">Import up to 500 dishes per batch.</p>
          )}
          {invalid && (
            <p role="alert">
              Enter a category, dish name and positive price with up to two
              decimals on every row.
            </p>
          )}
          <Button
            disabled={invalid || count > 0 || rows.length > 500}
            onClick={preview}
          >
            Preview import
          </Button>
        </>
      )}
    </fieldset>
  );
}
export function DishImage({ initial }: { initial?: string }) {
  const [url, set] = useState(initial ?? '');
  return url.startsWith('/api/v1/menu/photos/') ? (
    <>
      <input type="hidden" name="imageUrl" value={url} />
      <img
        className="size-32 rounded-2xl object-cover"
        alt="Dish preview"
        src={url}
      />
      <Button type="button" variant="ghost" onClick={() => set('')}>
        Remove image
      </Button>
    </>
  ) : (
    <Field
      label="Image URL"
      name="imageUrl"
      {...urlProps}
      value={url}
      onChange={(e) => set(e.target.value)}
    />
  );
}

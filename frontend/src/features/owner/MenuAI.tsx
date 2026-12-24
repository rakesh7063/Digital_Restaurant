import { scanPages } from './scanPages';
import { parseMenu } from './parseMenu';
import { useState, useEffect } from 'react';
import { ImagePlus, ScanLine, X, ZoomIn } from 'lucide-react';

import { Button } from '@/components/ui';

import { Field, selectStyle, urlProps } from './shared';

export type ScanRow = {
  sourcePage?: number;
  sizes?: { name: string; price: string }[];
  name: string;
  category: string;
  description: string;
  price: string;
  dietary: 'UNKNOWN' | 'VEGETARIAN' | 'NON_VEGETARIAN';
};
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
async function resize(file: File, online = false) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 12000000
  )
    throw Error('Choose JPEG, WebP or PNG files up to 12 MB each.');
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(
    1,
    (online ? 1600 : 2000) / Math.max(bitmap.width, bitmap.height),
  );
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!online) ctx.filter = 'grayscale(1) contrast(1.25)';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error('Could not process photo.'))),
      online ? 'image/jpeg' : 'image/png',
      online && scale === 1 ? 0.95 : 0.78,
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
  const [language, choose] = useState<'eng' | 'hin' | 'ben'>('eng');
  const [online, keepOnline] = useState<ScanRow[]>([]);
  const [checked, acknowledge] = useState(false);
  const [warning, warn] = useState('');
  const [status, progress] = useState('');
  const [text, transcript] = useState('');
  const [originals, keep] = useState<File[]>([]);
  const [files, select] = useState<File[]>([]);
  const [undo, remember] = useState<ScanRow[]>([]);
  const [expanded, expand] = useState<File>();
  const [selectionError, report] = useState('');
  const [issuesOnly, filter] = useState(false);
  const changed =
    originals.length > 0 &&
    (files.length !== originals.length ||
      files.some((f, i) => originals[i] !== f));
  function addPhotos(incoming: File[]) {
    const next = [...files];
    const errors = new Set<string>();
    for (const photo of incoming) {
      if (
        !['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) ||
        !photo.size ||
        photo.size > 12000000
      ) {
        errors.add('Choose JPEG, PNG or WebP photos up to 12 MB each.');
      } else if (
        next.some(
          (f) =>
            f.name === photo.name &&
            f.size === photo.size &&
            f.lastModified === photo.lastModified,
        )
      ) {
        errors.add('Photo already selected.');
      } else if (next.length === 3) {
        errors.add('Only three photos fit. Remove a page to add another.');
      } else next.push(photo);
    }
    report([...errors].join(' '));
    select(next);
  }
  const flags = duplicates(rows, existing);
  const count = flags.filter(Boolean).length;
  const incomplete = rows.map(
    (d) =>
      (!!d.sizes?.length &&
        (d.sizes.length < 2 ||
          d.sizes[0].price !== d.price ||
          d.sizes.some(
            (v) =>
              !/^\d+(?:\.\d{1,2})?$/.test(v.price) ||
              Number(v.price) < Number(d.price),
          ))) ||
      !d.name.trim() ||
      !d.category.trim() ||
      !/^(?!0(?:\.0{1,2})?$)(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(d.price),
  );
  const invalid = incomplete.some(Boolean);
  const issues = incomplete.filter((bad, i) => bad || flags[i]).length;
  const update = (i: number, patch: Partial<ScanRow>) => {
    remember([]);
    setRows(rows.map((r, j) => (i === j ? { ...r, ...patch } : r)));
  };
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <label className="grid gap-2 text-sm font-semibold">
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
      <div className="space-y-3">
        <div className="flex items-center justify-between text-sm font-semibold">
          Menu pages
          <span
            aria-live="polite"
            className="rounded-full bg-teal-50 px-3 py-1 text-teal-800"
          >
            {files.length} of 3
          </span>
        </div>
        {!!files.length && (
          <div className="grid grid-cols-3 gap-2">
            {files.map((file, i) => (
              <div key={i} className="relative min-w-0">
                <button
                  type="button"
                  aria-label={'Preview page ' + (i + 1)}
                  aria-pressed={expanded === file}
                  className="w-full overflow-hidden rounded-xl border bg-stone-50 text-sm font-medium aria-pressed:ring-2 aria-pressed:ring-primary"
                  onClick={() => expand(expanded === file ? undefined : file)}
                >
                  <span className="flex aspect-[3/4] items-center [&_img]:h-full [&_img]:object-contain">
                    <OriginalPage file={file} />
                  </span>
                  <span className="flex items-center justify-center gap-1 bg-white py-2">
                    Page {i + 1}
                    <ZoomIn className="size-4" />
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={'Remove page ' + (i + 1)}
                  className="absolute right-0 top-0 grid size-10 place-items-center rounded-full bg-black/75 text-white"
                  onClick={() => {
                    if (expanded === file) expand(undefined);
                    select(files.filter((f) => f !== file));
                    report('');
                  }}
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
          </div>
        )}
        {expanded && (
          <div className="space-y-2">
            <OriginalPage file={expanded} />
            <Button variant="outline" onClick={() => expand(undefined)}>
              Close photo
            </Button>
          </div>
        )}
        {files.length < 3 && (
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-teal-700/30 bg-teal-50/50 px-3 py-5 text-sm font-semibold text-primary hover:bg-teal-50 focus-within:ring-2 focus-within:ring-primary">
            <input
              className="sr-only"
              aria-label="Menu photos"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => {
                addPhotos(Array.from(e.currentTarget.files ?? []));
                e.currentTarget.value = '';
              }}
            />
            <ImagePlus className="size-5" />
            {files.length ? 'Add more photos' : 'Choose menu photos'}
          </label>
        )}
        {selectionError && (
          <p role="alert" className="text-sm text-amber-900">
            {selectionError}
          </p>
        )}
        {!!files.length && (
          <p className="text-sm text-muted">
            Unclear photos may be sent to an external scanning service. Check
            prices in ₹.
          </p>
        )}
        {changed && (
          <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm">
            Pages changed. Scan again to replace the previous dishes and edits.
          </p>
        )}
      </div>
      <Button
        className="w-full"
        disabled={!files.length || files.length > 3}
        onClick={() =>
          run(async () => {
            try {
              acknowledge(false);
              const result = await scanPages(files, language, progress, resize);
              if (result.warning && rows.length && !result.rows.length)
                throw Error(result.warning);
              keep(files);
              expand(undefined);
              filter(false);
              transcript(result.text);
              keepOnline(result.online);
              warn(result.warning);
              setRows(result.rows);
              remember([]);
              return;
            } finally {
              progress('');
            }
          })
        }
      >
        <ScanLine />
        {rows.length ? 'Scan again' : 'Scan & preview'}
      </Button>
      {warning && (
        <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm">
          {warning}
          <label className="mt-2 flex gap-2">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => acknowledge(e.target.checked)}
            />
            I checked the affected pages and prices.
          </label>
        </p>
      )}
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
      {originals.length > 0 && !online.length && (
        <details open={rows.length === 0}>
          <summary className="cursor-pointer font-medium">
            Check extracted text
          </summary>
          <p className="text-sm">Use one dish and price per line.</p>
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
            Update dishes
          </Button>
        </details>
      )}
      {text && !rows.length && !warning && (
        <p role="alert">No dishes selected.</p>
      )}
      {(originals.length > 0 || rows.length > 0) && (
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-teal-950 p-4 text-white">
            <div>
              <strong className="text-lg">
                {rows.length} {rows.length === 1 ? 'dish' : 'dishes'}
              </strong>
              <p className="text-sm text-teal-100">
                {rows.length - issues} ready
              </p>
            </div>
            {issues > 0 && (
              <button
                type="button"
                aria-pressed={issuesOnly}
                onClick={() => filter(!issuesOnly)}
                className="rounded-full bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-950"
              >
                {issuesOnly ? 'Show all' : issues + ' to review'}
              </button>
            )}
          </div>
          <p className="text-sm">Check prices and dietary labels.</p>
          {count > 0 && (
            <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm">
              Keep existing dishes and the first copy of each new dish.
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
              <article
                key={i}
                className={
                  issuesOnly && issues && !incomplete[i] && !flags[i]
                    ? 'hidden gap-2 rounded-xl border border-teal-100 p-3 focus-within:grid'
                    : 'grid gap-2 rounded-xl border p-3 ' +
                      (incomplete[i] || flags[i]
                        ? 'border-amber-300 bg-amber-50/50'
                        : 'border-teal-100')
                }
              >
                <div className="flex flex-wrap items-center justify-between">
                  <strong>
                    Dish {i + 1}
                    {r.sourcePage ? ' · Page ' + r.sourcePage : ''}
                  </strong>
                  <span className="text-amber-800">
                    {flags[i] || (incomplete[i] ? 'Missing details' : '')}
                  </span>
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
                    label={
                      r.sizes?.length ? r.sizes[0].name + ' (₹)' : 'Price (₹)'
                    }
                    inputMode="decimal"
                    value={r.price}
                    onChange={(e) =>
                      update(i, {
                        price: e.target.value,
                        sizes: r.sizes?.map((v, n) =>
                          n ? v : { ...v, price: e.target.value },
                        ),
                      })
                    }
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
                {r.sizes?.slice(1).map((size, n) => (
                  <Field
                    key={n}
                    label={size.name + ' (₹)'}
                    value={size.price}
                    inputMode="decimal"
                    onChange={(e) =>
                      update(i, {
                        sizes: r.sizes?.map((v, j) =>
                          j === n + 1 ? { ...v, price: e.target.value } : v,
                        ),
                      })
                    }
                  />
                ))}
                {!!r.sizes?.length && (
                  <Button
                    variant="outline"
                    onClick={() => update(i, { sizes: [], price: '' })}
                  >
                    Remove sizes
                  </Button>
                )}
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
            <p role="alert">Check dish names, categories and prices.</p>
          )}
          <Button
            className="w-full"
            disabled={
              (!!warning && !checked) ||
              changed ||
              invalid ||
              count > 0 ||
              rows.length > 500
            }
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

import { ScanMenu, type ScanRow } from './MenuAI';
import { ScanLine } from 'lucide-react';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { z } from 'zod';
import { Button, Input } from '@/components/ui';
import { staff } from '@/lib/api';
import { inr } from '@/lib/money';
import { Panel } from './shared';

const preview = z.object({
  token: z.string().nullable(),
  missing: z.array(z.string()),
  rows: z.array(
    z.object({
      line: z.number(),
      itemCode: z.string(),
      name: z.string(),
      category: z.string(),
      price: z.string(),
      status: z.enum(['new', 'update', 'unchanged', 'invalid']),
      errors: z.array(z.string()),
      description: z.string(),
      dietary: z.string(),
      available: z.boolean(),
      imageUrl: z.string().nullable(),
      preparationMinutes: z.number().nullable(),
      displayOrder: z.number().nullable(),
    }),
  ),
});
const summary = z.object({
  created: z.number(),
  updated: z.number(),
  unchanged: z.number(),
  categories: z.number(),
});
type Stage =
  | 'Scan menu photos'
  | 'Import Excel'
  | 'Export Excel'
  | 'Import preview'
  | 'Confirm import'
  | 'Import complete';
type Props = {
  scope: string[];
  categories: { id: string; name: string }[];
  dishes: { categoryId: string; name: string }[];
};
function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function BulkMenu({ scope, categories, dishes }: Props) {
  const client = useQueryClient();
  const [scanned, setScanned] = useState<ScanRow[]>([]);
  const [stage, open] = useState<Stage>();
  const [selected, select] = useState<string[]>([]);
  const [file, setFile] = useState<File>();
  const [result, show] = useState<z.infer<typeof preview>>();
  const [done, finish] = useState<z.infer<typeof summary>>();
  const [create, approve] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [onlyErrors, filter] = useState(false);
  const count = selected.length
    ? dishes.filter((d) => selected.includes(d.categoryId)).length
    : dishes.length;
  function reset(next?: Stage) {
    setFile(undefined);
    setScanned([]);
    select([]);
    show(undefined);
    finish(undefined);
    fail('');
    approve(false);
    filter(false);
    open(next);
  }
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    fail('');
    try {
      await work();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to complete the request.');
    } finally {
      setBusy(false);
    }
  }
  function download(template: boolean, batch = 0) {
    return run(async () => {
      const blob = await staff(
        'menu/excel/' + (template ? 'template' : 'export'),
        z.instanceof(Blob),
        template ? 'GET' : 'POST',
        template ? undefined : { categoryIds: selected, batch },
      );
      save(
        blob,
        template
          ? 'menu-template.xlsx'
          : 'restaurant-menu-' + (batch + 1) + '.xlsx',
      );
    });
  }
  function submit(confirm: boolean) {
    return run(async () => {
      let source = file;
      if (!confirm && stage === 'Scan menu photos') {
        const form = new FormData();
        form.set('rows', JSON.stringify({ dishes: scanned }));
        const blob = await staff(
          'menu/ai/workbook',
          z.instanceof(Blob),
          'POST',
          form,
        );
        source = new File([blob], 'scan.xlsx', { type: blob.type });
        setFile(source);
      }
      if (
        !source ||
        !source.name.toLowerCase().endsWith('.xlsx') ||
        source.size > 2097152 ||
        !source.size
      )
        throw new Error('Select a non-empty .xlsx file up to 2 MB.');
      const form = new FormData();
      form.set('file', source);
      if (!confirm) {
        const data = await staff('menu/excel/preview', preview, 'POST', form);
        show(data);
        filter(data.rows.some((r) => r.errors.length));
        open('Import preview');
        return;
      }
      if (!result?.token) return;
      form.set('token', result.token);
      form.set('confirmed', 'true');
      form.set('createCategories', String(create));
      finish(await staff('menu/excel/confirm', summary, 'POST', form));
      open('Import complete');
      await client.invalidateQueries({ queryKey: scope });
    });
  }
  const alert = error && (
    <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">
      {error}
    </p>
  );
  const rows = result?.rows ?? [];
  const invalid = rows.filter((r) => r.errors.length);
  const totals = scanned.length ? (
    <p className="font-semibold">
      {rows.length} {rows.length === 1 ? 'dish' : 'dishes'}
      {invalid.length > 0 ? ' · ' + invalid.length + ' to correct' : ''}
    </p>
  ) : (
    <div className="grid grid-cols-2 gap-2">
      {(['new', 'update', 'unchanged', 'invalid'] as const).map((status) => (
        <div key={status} className="rounded-xl bg-slate-50 p-3 capitalize">
          <strong>{rows.filter((r) => r.status === status).length}</strong>{' '}
          {status}
        </div>
      ))}
    </div>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-white p-3">
        <Button disabled={busy} onClick={() => reset('Scan menu photos')}>
          <ScanLine />
          Scan menu photos
        </Button>
        <Button
          disabled={busy}
          variant="outline"
          onClick={() => reset('Import Excel')}
        >
          <Upload />
          Import Excel
        </Button>
        <Button
          disabled={busy || !dishes.length}
          variant="outline"
          onClick={() => reset('Export Excel')}
        >
          <Download />
          Export Excel
        </Button>
        <Button disabled={busy} variant="ghost" onClick={() => download(true)}>
          <FileSpreadsheet />
          Download Template
        </Button>
      </div>
      {!stage && alert}
      {stage && (
        <Panel key={stage} title={stage} close={() => reset()} busy={busy}>
          {stage === 'Scan menu photos' && (
            <ScanMenu
              rows={scanned}
              setRows={setScanned}
              busy={busy}
              run={run}
              preview={() => submit(false)}
              existing={dishes.map((d) => ({
                name: d.name,
                category:
                  categories.find((c) => c.id === d.categoryId)?.name ?? '',
              }))}
            />
          )}
          {stage === 'Export Excel' && (
            <>
              <p>
                Leave all categories unchecked to export the whole menu. Keep
                item codes unchanged when editing dishes.
              </p>
              <div className="max-h-[45dvh] overflow-auto">
                {categories.map((c) => (
                  <label
                    key={c.id}
                    className="flex min-h-12 items-center gap-3 break-all"
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(c.id)}
                      onChange={(e) =>
                        select(
                          e.target.checked
                            ? [...selected, c.id]
                            : selected.filter((id) => id !== c.id),
                        )
                      }
                    />
                    {c.name}
                  </label>
                ))}
              </div>
              <p>
                {count} {count === 1 ? 'dish' : 'dishes'} selected
              </p>
              {Array.from({ length: Math.ceil(count / 500) }, (_, i) => (
                <Button
                  className="w-full"
                  key={i}
                  disabled={busy}
                  onClick={() => download(false, i)}
                >
                  {count <= 500
                    ? 'Download Excel'
                    : 'Download rows ' +
                      (i * 500 + 1) +
                      '–' +
                      Math.min(count, (i + 1) * 500)}
                </Button>
              ))}
            </>
          )}
          {stage === 'Import Excel' && (
            <>
              <p>
                Up to 500 dishes per workbook (2 MB). Replace sample rows before
                uploading. Export first to update existing dishes by item code.
              </p>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => download(true)}
              >
                Download Template
              </Button>
              <label className="block space-y-2">
                <span>Menu workbook</span>
                <Input
                  type="file"
                  accept=".xlsx"
                  disabled={busy}
                  onChange={(e) => {
                    setFile(e.target.files?.[0]);
                    fail('');
                  }}
                />
              </label>
              <Button disabled={busy || !file} onClick={() => submit(false)}>
                Preview import
              </Button>
            </>
          )}
          {stage === 'Import preview' && result && (
            <>
              {scanned.length > 0 && (
                <Button
                  variant="outline"
                  onClick={() => open('Scan menu photos')}
                >
                  Edit scanned dishes
                </Button>
              )}
              {totals}
              {invalid.length > 0 ? (
                <div className="space-y-2 rounded-xl bg-red-50 p-3 text-red-900">
                  <p role="alert">
                    {scanned.length
                      ? 'Edit the highlighted dishes.'
                      : 'Correct the listed rows and upload again.'}
                  </p>
                  <Button
                    variant="outline"
                    onClick={() =>
                      save(
                        new Blob(
                          [
                            invalid
                              .map(
                                (r) =>
                                  'Row ' + r.line + ' · ' + r.errors.join(' '),
                              )
                              .join('\n'),
                          ],
                          { type: 'text/plain' },
                        ),
                        'menu-errors.txt',
                      )
                    }
                  >
                    Download error report
                  </Button>
                  <label className="block">
                    <input
                      type="checkbox"
                      checked={onlyErrors}
                      onChange={(e) => filter(e.target.checked)}
                    />{' '}
                    Show invalid rows only
                  </label>
                </div>
              ) : !result.token ? (
                <p>All dishes are unchanged.</p>
              ) : null}
              <div className="max-h-[38dvh] divide-y overflow-y-auto rounded-xl border px-3">
                {(onlyErrors ? invalid : rows).map((r) => (
                  <details key={r.line} className="break-words py-3">
                    <summary className="cursor-pointer">
                      {!scanned.length && (
                        <>
                          <b>
                            Row {r.line} · {r.status}
                          </b>{' '}
                          · {r.itemCode}
                          <br />
                        </>
                      )}
                      {r.name} · {r.category}{' '}
                      {r.status !== 'invalid' && inr(r.price)}
                      {r.errors.map((e) => (
                        <span className="block text-sm text-red-800" key={e}>
                          {e}
                        </span>
                      ))}
                    </summary>
                    <p>{r.description}</p>
                    <p>
                      {r.dietary === 'UNKNOWN'
                        ? 'Diet not specified'
                        : r.dietary === 'VEGETARIAN'
                          ? 'Vegetarian'
                          : 'Non-vegetarian'}{' '}
                      · {r.available ? 'Available' : 'Unavailable'}
                    </p>
                    {!scanned.length && (
                      <>
                        <p>
                          Preparation (min) {r.preparationMinutes ?? '—'} ·
                          Display order {r.displayOrder}
                        </p>
                        <p>{r.imageUrl}</p>
                      </>
                    )}
                  </details>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {!scanned.length && (
                  <Button
                    variant="outline"
                    onClick={() => reset('Import Excel')}
                  >
                    Change file
                  </Button>
                )}
                {result.token && (
                  <Button onClick={() => open('Confirm import')}>
                    Review changes
                  </Button>
                )}
              </div>
            </>
          )}
          {stage === 'Confirm import' && result && (
            <>
              {totals}
              <p>
                {scanned.length
                  ? 'Imported dishes will be available to order.'
                  : 'Apply these changes to your menu? Blank optional cells clear saved values. Other dishes, sizes, extras and order history stay intact.'}
              </p>
              {!!result.missing.length && (
                <label className="block break-words rounded-xl bg-amber-50 p-3">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={create}
                    onChange={(e) => approve(e.target.checked)}
                  />{' '}
                  Create missing categories · {result.missing.join(', ')}
                </label>
              )}
              <div className="flex gap-2">
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() => {
                    fail('');
                    open('Import preview');
                  }}
                >
                  Back
                </Button>
                <Button
                  disabled={busy || (!create && !!result.missing.length)}
                  onClick={() => submit(true)}
                >
                  Confirm import
                </Button>
              </div>
            </>
          )}
          {stage === 'Import complete' && done && (
            <>
              <p
                role="status"
                className="rounded-xl bg-teal-50 p-4 text-teal-900"
              >
                {scanned.length ? (
                  done.created +
                  (done.created === 1 ? ' dish added' : ' dishes added')
                ) : (
                  <>
                    {done.created} dishes created · {done.updated} updated ·{' '}
                    {done.unchanged} unchanged · {done.categories} categories
                    created
                  </>
                )}
              </p>
              <Button onClick={() => reset()}>Done</Button>
            </>
          )}
          {busy && stage !== 'Scan menu photos' && (
            <p role="status">Working…</p>
          )}
          {alert}
        </Panel>
      )}
    </>
  );
}

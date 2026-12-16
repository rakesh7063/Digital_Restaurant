import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { staff } from '@/lib/api';
import { Button, Card } from '@/components/ui';
import { tables, qr, type Props } from './api';
import { Panel, Field, Fields, useSave, Pending, value } from './shared';
import './qr.css';
function Code({ id, name, scope }: Props & { id: string; name: string }) {
  const q = useQuery({
    queryKey: [...scope, 'code', id],
    queryFn: () => qr(id),
    gcTime: 0,
    staleTime: 0,
  });
  const [failed, set] = useState(false);
  const [busy, wait] = useState(false);
  const action = useSave(scope);
  if (!q.data || q.error) return <Pending query={q} />;
  async function download() {
    set(false);
    wait(true);
    try {
      const blob = await staff('tables/' + id + '/qr.png', z.instanceof(Blob));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'table-' + id + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      set(true);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {action.feedback}
      <div className="table-code text-center">
        <h2 className="break-words text-2xl font-bold">{name}</h2>
        <img
          src={q.data.image}
          className="mx-auto w-72 max-w-full"
          alt={'Ordering QR for ' + name}
        />
        <p>Scan to order</p>
      </div>
      <QrDestination origin={q.data.origin} />
      {failed && <p role="alert">Download failed. Please retry.</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || action.busy} onClick={download}>
          Download PNG
        </Button>
        <Button
          variant="outline"
          disabled={action.busy}
          onClick={() => window.print()}
        >
          Print QR
        </Button>
      </div>
      <p>
        Replacing the code invalidates printed copies and ends the current
        session. Unsettled orders block rotation.
      </p>
      <Button
        variant="outline"
        disabled={action.busy || busy}
        onClick={() => {
          if (window.confirm('Replace this QR and revoke the current session?'))
            void action.save(
              'tables/' + id + '/qr/rotate',
              undefined,
              'POST',
              'QR replaced. Print a new copy.',
            );
        }}
      >
        Replace QR
      </Button>
    </>
  );
}
export function Tables(props: Props) {
  const q = useQuery({
    queryKey: [...props.scope, 'owner-tables'],
    queryFn: tables,
    refetchInterval: 10000,
  });
  const [edit, set] = useState<string>();
  const [code, preview] = useState<string>();
  const action = useSave(props.scope);
  if (!q.data || q.error) return <Pending query={q} />;
  const t = q.data.find((t) => t.id === edit),
    selected = q.data.find((t) => t.id === code);
  const open = (id: string) => {
    action.clear();
    set(id);
  };
  return (
    <div className="space-y-4">
      <Button onClick={() => open('')}>Add table</Button>
      {edit === undefined && action.feedback}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {!q.data.length && <p>No tables yet.</p>}
        {q.data.map((row) => (
          <Card key={row.id} className="space-y-3">
            <h2 className="break-words text-xl font-bold">{row.name}</h2>
            <p className="text-sm">
              {row.capacity} seats · {row.status}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                aria-label={'QR for ' + row.name}
                onClick={() => preview(row.id)}
              >
                View QR
              </Button>
              <Button
                variant="outline"
                aria-label={'Edit ' + row.name}
                onClick={() => open(row.id)}
              >
                Edit
              </Button>
            </div>
          </Card>
        ))}
      </div>
      {selected && (
        <Panel title="Table QR" close={() => preview(undefined)}>
          <Code {...props} id={selected.id} name={selected.name} />
        </Panel>
      )}
      {edit !== undefined && (
        <Panel
          title={edit ? 'Edit table' : 'Add table'}
          close={() => set(undefined)}
          busy={action.busy}
        >
          {action.feedback}
          <Fields
            busy={action.busy}
            submit={async (f) => {
              if (
                await action.save(
                  edit ? 'tables/' + edit : 'tables',
                  {
                    name: value(f, 'name'),
                    capacity: Number(value(f, 'capacity')),
                    ...(edit ? { enabled: f.has('enabled') } : {}),
                  },
                  edit ? 'PATCH' : 'POST',
                )
              )
                set(undefined);
            }}
          >
            <Field
              label="Table name"
              name="name"
              maxLength={80}
              defaultValue={t?.name}
            />
            <Field
              label="Seats"
              name="capacity"
              type="number"
              min={1}
              max={100}
              defaultValue={t?.capacity ?? 4}
            />
            {edit && (
              <label className="flex min-h-11 items-center gap-2">
                <input
                  name="enabled"
                  type="checkbox"
                  defaultChecked={t?.status !== 'DISABLED'}
                />
                Enabled
              </label>
            )}
          </Fields>
          {edit && (
            <Button
              variant="ghost"
              disabled={action.busy}
              onClick={async () => {
                if (
                  window.confirm('Delete this unused table?') &&
                  (await action.save(
                    'tables/' + edit,
                    undefined,
                    'DELETE',
                    'Table deleted',
                  ))
                )
                  set(undefined);
              }}
            >
              Delete table
            </Button>
          )}
        </Panel>
      )}
    </div>
  );
}

export function QrDestination({ origin }: { origin: string }) {
  const { hostname, protocol } = new URL(origin);
  const local = /^(localhost|127[.].*|0[.]0[.]0[.]0|\[::1\])$/.test(hostname);
  return (
    <div className="rounded-xl border border-border p-3 text-sm">
      <p className="font-semibold">Guest destination</p>
      <p className="break-all text-muted">{origin}</p>
      {local ? (
        <p role="alert" className="mt-2 text-amber-900">
          This code only works on this device. Set APP_BASE_URL to an address
          reachable from guest phones before printing.
        </p>
      ) : protocol !== 'https:' ? (
        <p role="alert" className="mt-2 text-amber-900">
          Use HTTPS before sharing this code with guests.
        </p>
      ) : (
        <p className="mt-2">Test with a phone before printing.</p>
      )}
    </div>
  );
}

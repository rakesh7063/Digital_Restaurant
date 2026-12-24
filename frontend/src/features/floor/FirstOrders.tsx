import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/ui';
import { staff } from '@/lib/api';
import { inr } from '@/lib/money';
import { clock, type Action } from './api';
import { toast } from 'sonner';
const row = z.object({
  id: z.uuid(),
  reference: z.string(),
  table: z.object({ name: z.string() }),
  joining: z.boolean(),
  submittedAt: z.string(),
  expiresAt: z.string(),
  total: z.string(),
  notes: z.string().nullable(),
  status: z.string(),
  reason: z.string().nullable(),
  items: z.array(z.object({ name: z.string(), quantity: z.number() })),
});
const schema = z.object({
  pending: row.array(),
  history: row.array().optional(),
  minutes: z.number().optional(),
  repeated: z.number().optional(),
});
export function FirstOrders({
  scope,
  zone,
  act,
}: {
  scope: string[];
  zone: string;
  act: Action;
}) {
  const q = useQuery({
    queryKey: [...scope, 'floor', 'verification'],
    queryFn: () => staff('first-orders', schema),
    refetchInterval: 6000,
    staleTime: 0,
  });
  const [present, check] = useState<string>();
  if (!q.data)
    return q.error ? (
      <p role="alert">Unable to load first order requests. Retrying…</p>
    ) : null;
  const { pending, history, minutes, repeated } = q.data;
  return (
    <section className="space-y-3 rounded-2xl border bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-primary">
          First Order Requests · {pending.length}
        </h2>
        <span className="text-sm text-muted">
          Waiting for staff verification
        </span>
      </div>
      {pending.length > 0 && (
        <p className="text-sm">
          Match the reference on the guest’s screen at the table. Approve only
          the device you verified.
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {pending.map((r) => (
          <article
            key={r.id}
            className="min-w-0 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4"
          >
            <div className="flex flex-wrap justify-between gap-2 font-bold">
              <span>{r.table.name}</span>
              <span className="font-mono tracking-wide">#{r.reference}</span>
            </div>
            <p className="text-sm">
              {clock(r.submittedAt, zone)} · Expires {clock(r.expiresAt, zone)}
            </p>
            {r.joining ? (
              <strong>
                Join the current visit · This device will see all orders and the
                bill.
              </strong>
            ) : (
              <>
                <ul>
                  {r.items.map((i, n) => (
                    <li key={n}>
                      {i.quantity} × {i.name}
                    </li>
                  ))}
                </ul>
                {r.notes && <p>{r.notes}</p>}
                <strong>Estimated total · {inr(r.total)}</strong>
              </>
            )}
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={present === r.id}
                onChange={(e) => check(e.target.checked ? r.id : undefined)}
              />
              Guest present · Reference matches
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={present !== r.id}
                onClick={() =>
                  act('first-orders/' + r.id + '/approve', { present: true })
                }
              >
                {r.joining ? 'Approve device' : 'Accept Order'}
              </Button>
              <Button
                variant="outline"
                onClick={() => act('first-orders/' + r.id + '/reject', {})}
              >
                Reject
              </Button>
            </div>
          </article>
        ))}
      </div>
      {history && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">
            Verification history & settings · {repeated} repeated devices
          </summary>
          <p className="mt-2 text-sm">
            Repeated devices sent at least three unanswered or declined requests
            in ten minutes.
          </p>
          <form
            className="my-3 flex flex-wrap items-center gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const value = Number(
                new FormData(e.currentTarget).get('minutes'),
              );
              try {
                await staff(
                  'first-orders/settings',
                  z.object({ id: z.uuid() }),
                  'PATCH',
                  { minutes: value },
                );
                await q.refetch();
                toast.success('Request expiry updated');
              } catch {
                toast.error('Could not change expiry');
              }
            }}
          >
            <label>
              Expiry in minutes{' '}
              <input
                className="w-20 rounded-lg border p-2"
                name="minutes"
                type="number"
                required
                min="1"
                max="15"
                defaultValue={minutes}
              />
            </label>
            <Button type="submit" variant="outline">
              Save expiry
            </Button>
          </form>
          {history.map((r) => (
            <p className="border-t py-2 text-sm" key={r.id}>
              {r.table.name} · #{r.reference} · {clock(r.submittedAt, zone)} ·{' '}
              {r.status} · {r.reason}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}

import { useState, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Minus } from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { Loading, Notice } from '@/components/shared';
import { randomId } from '@/lib/randomId';
import { inr } from '@/lib/money';
import { menu, type Snapshot, type Action } from './api';

export function Manual({
  scope,
  data,
  initial,
  act,
  done,
}: {
  scope: string[];
  data: Snapshot;
  initial?: string;
  act: Action;
  done: () => void;
}) {
  const [selected, select] = useState(initial ?? '');
  const [search, find] = useState('');
  const [notes, setNotes] = useState('');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const previous = useRef<{ key: string; id: string } | null>(null);
  const dishes = useQuery({
    queryKey: [...scope, 'manual-menu'],
    queryFn: menu,
    staleTime: 0,
    refetchInterval: 30000,
  });
  if (dishes.error)
    return <Notice title={dishes.error.message} retry={dishes.refetch} />;
  if (!dishes.data) return <Loading />;
  const tables = data.tables.filter(
    (t) =>
      t.session &&
      Date.parse(t.session.expiresAt) > Date.now() &&
      !data.bills.some((b) => b.sessionId === t.session?.id),
  );
  const current = tables.find((t) => t.session?.id === selected);
  const lines = dishes.data.filter((d) => counts[d.id] > 0);
  const valid =
    !!current &&
    lines.length > 0 &&
    lines.length <= 50 &&
    lines.every((d) => d.available) &&
    Object.values(counts).filter((n) => n > 0).length === lines.length;
  const shown = dishes.data.filter(
    (d) =>
      counts[d.id] ||
      d.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  async function submit() {
    if (!valid) return;
    const body = {
      sessionId: selected,
      items: lines.map((d) => ({
        menuItemId: d.id,
        quantity: counts[d.id],
        expectedPrice: d.price,
      })),
      notes: notes.trim() || undefined,
    };
    const key = JSON.stringify(body);
    if (previous.current?.key !== key)
      previous.current = { key, id: randomId() };
    if (await act('orders', { ...body, requestId: previous.current.id }))
      done();
    else await dishes.refetch();
  }
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label className="block">
        Active table
        <select
          className="mt-2 block min-h-12 w-full rounded-xl border border-border px-2"
          required
          value={current ? selected : ''}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Select a table</option>
          {tables.map((t) => (
            <option key={t.id} value={t.session?.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      {!tables.length && <p>Start a session on an available table first.</p>}
      <Input
        aria-label="Find dishes"
        type="search"
        placeholder="Find dishes"
        value={search}
        onChange={(e) => find(e.target.value)}
      />
      <div className="max-h-[35vh] overflow-y-auto">
        {!shown.length && <p>No matching dishes.</p>}
        {shown.map((d) => {
          const count = counts[d.id] ?? 0;
          const update = (n: number) => setCounts({ ...counts, [d.id]: n });
          return (
            <div
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-3"
            >
              <div>
                <p className="font-semibold">{d.name}</p>
                <p className="text-sm">
                  {d.available ? inr(d.price) : 'Sold out'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {count > 0 && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-11"
                      aria-label={'Decrease ' + d.name}
                      onClick={() => update(count - 1)}
                    >
                      <Minus />
                    </Button>
                    {count}
                  </>
                )}
                <Button
                  type="button"
                  className="w-11"
                  aria-label={'Add ' + d.name}
                  disabled={!d.available || count >= 99}
                  onClick={() => update(count + 1)}
                >
                  <Plus />
                </Button>
              </div>
            </div>
          );
        })}
      </div>
      <label className="block">
        Kitchen notes (optional)
        <textarea
          className="mt-2 block w-full rounded-xl border border-border p-3"
          rows={2}
          maxLength={300}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      {Object.values(counts).filter((n) => n > 0).length !== lines.length && (
        <div role="alert">
          A selected dish was removed from the menu.{' '}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setCounts(
                Object.fromEntries(lines.map((d) => [d.id, counts[d.id]])),
              )
            }
          >
            Remove missing dishes
          </Button>
        </div>
      )}
      <p className="text-sm text-muted">
        Review the quantities above. The server checks each price before adding
        the order to the new queue.
      </p>
      {lines.length > 50 && (
        <p role="alert">Use at most 50 different dishes per order.</p>
      )}
      <Button disabled={!valid} className="w-full">
        Submit manual order
      </Button>
    </form>
  );
}

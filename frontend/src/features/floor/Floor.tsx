import { FirstOrders } from './FirstOrders';
import { useState, useRef, useEffect, type ReactNode } from 'react';
import { X, Users, RefreshCw, Plus, Radio } from 'lucide-react';
import { toast } from 'sonner';
import { Loading, Notice } from '@/components/shared';
import { Button, Input } from '@/components/ui';
import { cn } from '@/lib/utils';
import { inr } from '@/lib/money';
import { useFloor } from './useFloor';
import {
  forTable,
  kinds,
  clock,
  type Table,
  type Order,
  type Action,
} from './api';
import { Ticket, Queue, Calls, type Tools } from './Orders';
import { Manual } from './Manual';
type Panel = {
  type: 'table' | 'order' | 'reject' | 'manual' | 'close';
  id: string;
};
function Drawer({
  title,
  children,
  close,
  busy,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="detail-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-lg overflow-auto bg-white px-5 pb-8 text-foreground backdrop:bg-primary/50"
    >
      <div className="sticky top-0 z-10 mb-4 flex items-center justify-between gap-3 border-b border-border bg-white py-4">
        <h2 id="detail-title" className="text-xl font-bold">
          {title}
        </h2>
        <Button
          variant="outline"
          aria-label="Close details"
          disabled={busy}
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {children}
      </fieldset>
    </dialog>
  );
}
const labels = {
  AVAILABLE: 'Available',
  OCCUPIED: 'Occupied',
  DISABLED: 'Disabled',
};
function Reject({ row, act }: { row: Order; act: Action }) {
  const [reason, set] = useState('');
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason.trim())
          void act('orders/' + row.id + '/reject', { reason: reason.trim() });
      }}
    >
      <p>
        {row.tableName} · #{row.number}
      </p>
      <label className="block">
        Reason shown to guest
        <textarea
          className="mt-2 block w-full rounded-xl border border-border p-3"
          value={reason}
          onChange={(e) => set(e.target.value)}
          required
          maxLength={200}
        />
      </label>
      <Button disabled={!reason.trim()} className="bg-red-800 hover:bg-red-900">
        Reject order
      </Button>
    </form>
  );
}
const titles = {
  table: 'Session details',
  order: 'Order details',
  reject: 'Reject order',
  manual: 'New manual order',
  close: 'Close session?',
};
type Props = {
  scope: string[];
  queue: boolean;
  readOnly: boolean;
  events: import('../notifications/events').ServiceEvent[];
  zone: string;
};
export function Floor({ scope, queue, readOnly, zone, events }: Props) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [panel, setPanel] = useState<Panel | null>(null);
  const { query, live, busy, issue, setIssue, act } = useFloor(scope);
  const data = query.data;
  function show(panel: Panel | null) {
    setPanel(panel);
    setIssue('');
  }
  function done() {
    show(null);
    toast.success('Order added to the new queue.');
  }
  const perform: Action = async (path, body) => {
    const ok = await act(path, body);
    if (ok) {
      show(null);
      toast.success('Updated successfully');
    }
    return ok;
  };
  const tools: Tools = {
    zone,
    readOnly,
    act: perform,
    inspect: (row) => show({ type: 'order', id: row.id }),
    reject: (row) => show({ type: 'reject', id: row.id }),
  };
  if (!data)
    return query.error ? (
      <Notice title={query.error.message} retry={query.refetch} />
    ) : (
      <Loading />
    );
  const selected = data.tables.find((t) => t.id === panel?.id);
  const order = data.orders.find((o) => o.id === panel?.id);
  const rows = data.tables.filter(
    (t) =>
      (!filter || t.status === filter) &&
      t.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const warning = (issue || query.error) && (
    <p className="rounded-xl bg-amber-100 p-4" role="alert">
      {issue || 'Could not refresh. Showing the last known state.'}
    </p>
  );
  function tile(t: Table) {
    const { orders, calls, bill } = forTable(data!, t);
    const ready = orders.filter((o) => o.status === 'READY').length;
    return (
      <button
        key={t.id}
        onClick={() => show({ type: 'table', id: t.id })}
        className="flex min-h-40 min-w-0 flex-col items-start gap-3 rounded-2xl border border-border bg-white p-4 text-left shadow-sm hover:border-accent"
      >
        <strong className="text-lg text-primary">{t.name}</strong>
        <span
          className={cn(
            'rounded-full px-3 py-1 text-xs font-bold',
            t.status === 'AVAILABLE'
              ? 'bg-teal-50 text-teal-800'
              : t.status === 'OCCUPIED'
                ? 'bg-amber-100 text-amber-900'
                : 'bg-slate-100',
          )}
        >
          {labels[t.status]}
        </span>
        <span className="flex items-center gap-2 text-sm text-muted">
          <Users size={16} />
          {t.capacity} seats
        </span>
        {t.session && (
          <span className="text-sm">
            {orders.length} {orders.length === 1 ? 'order' : 'orders'}
            {ready ? ' · ' + ready + ' ready' : ''}
            {bill
              ? ' · Bill issued'
              : calls.some((c) => c.kind === 'BILL')
                ? ' · Bill requested'
                : ''}
            {calls.length
              ? ' · ' +
                calls.length +
                (calls.length === 1 ? ' request' : ' requests')
              : ''}
          </span>
        )}
      </button>
    );
  }
  function detail(table: Table) {
    const { orders, calls, bill } = forTable(data!, table);
    const id = table.session?.id;
    return (
      <>
        <h3 className="text-lg font-bold">
          {table.name} · {table.capacity} seats
        </h3>
        <p>
          {labels[table.status]}
          {table.session
            ? ' · Session expires at ' + clock(table.session.expiresAt, zone)
            : ''}
        </p>
        {bill && (
          <p>
            Bill #{bill.number} · {inr(bill.total)} due
          </p>
        )}
        {calls.map((c) => (
          <p key={c.id}>{kinds[c.kind]}</p>
        ))}
        {!readOnly && table.status === 'AVAILABLE' && (
          <Button onClick={() => perform('tables/' + table.id + '/sessions')}>
            Start session
          </Button>
        )}
        {!readOnly && id && !bill && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => show({ type: 'manual', id })}>
              New manual order
            </Button>
            {!orders.length && (
              <Button
                variant="outline"
                onClick={() => show({ type: 'close', id })}
              >
                Close session
              </Button>
            )}
          </div>
        )}
        {orders.map((row) => (
          <Ticket key={row.id} row={row} tools={tools} detail />
        ))}
      </>
    );
  }
  return (
    <div className="space-y-5 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-3">
        <span
          role="status"
          className="flex items-center gap-2 text-sm font-semibold text-muted"
        >
          <Radio
            className={live ? 'text-accent' : 'text-amber-700'}
            size={18}
          />
          {live ? 'Live updates' : 'Polling every 6 seconds'}
        </span>
        <Button
          className="ml-auto"
          variant="outline"
          disabled={busy || query.isFetching}
          onClick={() => query.refetch()}
        >
          <RefreshCw />
          Refresh
        </Button>
        {!readOnly && (
          <Button
            disabled={busy}
            onClick={() => show({ type: 'manual', id: '' })}
          >
            <Plus />
            New manual order
          </Button>
        )}
      </div>
      {!panel && warning}
      <fieldset className="min-w-0 space-y-6" disabled={busy}>
        {!readOnly && <FirstOrders scope={scope} zone={zone} act={perform} />}
        <div
          className={cn(
            'grid items-start gap-6',
            !readOnly &&
              'lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_20rem]',
          )}
        >
          {queue ? (
            <Queue rows={data.orders} tools={tools} />
          ) : (
            <section className="min-w-0 space-y-4" aria-label="Table board">
              <div className="flex flex-wrap gap-2">
                {['', ...Object.keys(labels)].map((key) => (
                  <Button
                    key={key}
                    variant={filter === key ? 'default' : 'outline'}
                    aria-pressed={filter === key}
                    className="px-3"
                    onClick={() => setFilter(key)}
                  >
                    {key ? labels[key as keyof typeof labels] : 'All'}{' '}
                    {data.tables.filter((t) => !key || t.status === key).length}
                  </Button>
                ))}
              </div>
              <Input
                aria-label="Search tables"
                type="search"
                placeholder="Search tables"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
                {rows.map(tile)}
              </div>
              {!rows.length && (
                <p role="status">
                  {data.tables.length
                    ? 'No matching tables.'
                    : 'No tables configured.'}
                </p>
              )}
            </section>
          )}
          {!readOnly && (
            <aside className="min-w-0 space-y-6">
              {!queue && <Queue compact rows={data.orders} tools={tools} />}
              <Calls rows={data.requests} act={perform} />
            </aside>
          )}
        </div>
        {!readOnly && (
          <details className="text-sm">
            <summary className="min-h-11 cursor-pointer font-semibold">
              Recent activity
            </summary>
            {!events.length && 'No recent events.'}
            {events.slice(0, 8).map((e) => (
              <p key={e.id} className="py-1 capitalize">
                {clock(e.createdAt, zone)} ·{' '}
                {e.kind.toLowerCase().replaceAll('_', ' ')}
              </p>
            ))}
          </details>
        )}
      </fieldset>
      {panel && (
        <Drawer
          key={panel.type}
          title={titles[panel.type]}
          close={() => show(null)}
          busy={busy}
        >
          {warning}
          {panel.type === 'table' &&
            (selected ? (
              detail(selected)
            ) : (
              <p>This table is no longer available.</p>
            ))}
          {panel.type === 'order' &&
            (order ? (
              <Ticket row={order} tools={tools} detail />
            ) : (
              <p>This order is no longer active.</p>
            ))}
          {panel.type === 'reject' && order?.status !== 'PENDING' && (
            <p>This order is no longer awaiting confirmation.</p>
          )}
          {panel.type === 'reject' && order?.status === 'PENDING' && (
            <Reject row={order} act={perform} />
          )}
          {panel.type === 'close' && (
            <>
              <p>
                End this visit and release the table? The guest will lose
                access.
              </p>
              <Button
                onClick={() =>
                  perform('tables/sessions/' + panel.id + '/close')
                }
              >
                Confirm close
              </Button>
            </>
          )}
          {panel.type === 'manual' && (
            <Manual
              scope={scope}
              data={data}
              initial={panel.id}
              act={act}
              done={done}
            />
          )}
        </Drawer>
      )}
    </div>
  );
}

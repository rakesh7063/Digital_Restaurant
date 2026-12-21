import { useState } from 'react';
import { Button, Card } from '@/components/ui';
import { inr } from '@/lib/money';
import {
  type Action,
  type Order,
  type Service,
  kinds,
  stages,
  clock,
} from './api';
export type Tools = {
  zone: string;
  readOnly: boolean;
  act: Action;
  inspect: (order: Order) => void;
  reject: (order: Order) => void;
};
export function Ticket({
  row,
  tools,
  detail = false,
}: {
  row: Order;
  tools: Tools;
  detail?: boolean;
}) {
  const { zone, inspect, act, reject, readOnly } = tools;
  return (
    <Card className="space-y-3 rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold">{row.tableName}</h3>
        <span className="rounded-full bg-teal-50 px-3 py-1 text-sm font-bold text-accent">
          {stages[row.status]}
        </span>
      </div>
      <p className="text-sm text-muted">
        #{row.number} · {clock(row.createdAt, zone)} ·{' '}
        {row.manual ? 'Staff' : 'QR'}
      </p>
      {row.items.map((i, n) => (
        <p className="flex justify-between gap-3 text-sm" key={n}>
          <span>
            {i.quantity} × {i.name}
          </span>
          <span>{inr(i.lineTotal)}</span>
        </p>
      ))}
      {row.notes && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm">
          Notes · {row.notes}
        </p>
      )}
      <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
        <strong>{inr(row.total)}</strong>
        {!detail && (
          <Button variant="ghost" onClick={() => inspect(row)}>
            Details
          </Button>
        )}
      </div>
      {!readOnly && row.status === 'PENDING' && (
        <div className="flex flex-wrap gap-2">
          <Button
            className="grow"
            onClick={() => act('orders/' + row.id + '/confirm')}
          >
            Confirm
          </Button>
          <Button
            variant="outline"
            className="grow text-red-800"
            onClick={() => reject(row)}
          >
            Reject
          </Button>
        </div>
      )}
      {!readOnly && row.status === 'READY' && (
        <Button
          className="w-full"
          onClick={() => act('orders/' + row.id + '/serve')}
        >
          Mark served
        </Button>
      )}
    </Card>
  );
}
export function group(row: Order) {
  return row.status === 'PENDING'
    ? 'New'
    : row.status === 'SERVED'
      ? 'Served'
      : 'Active';
}
export function Queue({
  rows,
  tools,
  compact = false,
}: {
  rows: Order[];
  tools: Tools;
  compact?: boolean;
}) {
  const [tab, setTab] = useState('New');
  const shown = rows.filter((o) => group(o) === tab);
  return (
    <section className="space-y-4" aria-label="Order queue">
      <h2 className="text-xl font-bold text-primary">
        {compact ? 'Incoming orders' : 'Order queue'}
      </h2>
      <div className="flex flex-wrap gap-1">
        {['New', 'Active', 'Served'].map((name) => (
          <Button
            key={name}
            variant={name === tab ? 'default' : 'outline'}
            className="grow px-2"
            aria-pressed={name === tab}
            onClick={() => setTab(name)}
          >
            {name} {rows.filter((o) => group(o) === name).length}
          </Button>
        ))}
      </div>
      {!shown.length && (
        <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted">
          No {tab.toLowerCase()} orders.
        </p>
      )}
      <div
        className={
          compact
            ? 'space-y-3'
            : 'grid items-start gap-4 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2'
        }
      >
        {shown.map((o) => (
          <Ticket key={o.id} row={o} tools={tools} />
        ))}
      </div>
    </section>
  );
}
export function Calls({ rows, act }: { rows: Service[]; act: Action }) {
  return (
    <section className="space-y-3" aria-label="Service requests">
      <h2 className="text-xl font-bold text-primary">
        Service requests{' '}
        <span className="rounded-full bg-primary px-2 py-1 text-sm text-white">
          {rows.length}
        </span>
      </h2>
      {!rows.length && (
        <p className="text-sm text-muted">No outstanding requests.</p>
      )}
      {rows.map((row) => {
        const minutes = Math.max(
          0,
          Math.floor((Date.now() - Date.parse(row.createdAt)) / 60000),
        );
        return (
          <Card key={row.id} className="space-y-3 rounded-2xl p-4">
            <h3 className="font-bold">
              {row.tableName} · {kinds[row.kind]}
            </h3>
            <p className="text-sm text-muted">
              {minutes ? minutes + ' min ago' : 'Just now'}
              {row.acknowledgedAt ? ' · Acknowledged' : ''}
            </p>
            <div className="flex flex-wrap gap-2">
              {!row.acknowledgedAt && (
                <Button
                  variant="outline"
                  onClick={() => act('requests/' + row.id + '/acknowledge')}
                >
                  Acknowledge
                </Button>
              )}
              <Button onClick={() => act('requests/' + row.id + '/resolve')}>
                {row.kind === 'WATER' && Number(row.waterPrice) > 0
                  ? 'Delivered - charge ' + inr(row.waterPrice!)
                  : 'Resolve'}
              </Button>
              {row.kind === 'WATER' && Number(row.waterPrice) > 0 && (
                <Button
                  variant="outline"
                  onClick={() => act('requests/' + row.id + '/cancel-water')}
                >
                  Cancel without charge
                </Button>
              )}
            </div>
          </Card>
        );
      })}
    </section>
  );
}

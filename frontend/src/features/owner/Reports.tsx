import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { Button, Card } from '@/components/ui';
import { Table } from '@/components/ui/Table';
import { useStaffUpdates } from '@/lib/useStaffUpdates';
import { inr } from '@/lib/money';
import {
  currentOrders,
  activity,
  report,
  series,
  shift,
  tables,
  type Props,
} from './api';
import { Field, Row, Pending, value } from './shared';
export default function Reports({ scope, zone, path }: Props) {
  const detailed = path === '/owner/reports';
  const live = useStaffUpdates(scope[0], scope[1], 'sales');
  const [filter, set] = useState<{ from: string; to: string }>();
  const [invalid, warn] = useState(false);
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(
    new Date(),
  );
  const { from, to } = filter ?? { from: today, to: today };
  const start = filter ? from : shift(today, -6);
  const q = useQuery({
    queryKey: [...scope, 'sales', zone, from, to, start, detailed],
    refetchInterval: live ? 30000 : 7000,
    staleTime: 0,
    queryFn: async () => {
      const [sales, week, room, audit, open] = await Promise.all([
        report(from, to),
        start === from ? undefined : report(start, to),
        tables(),
        detailed ? activity() : [],
        currentOrders(),
      ]);
      return { sales, week, room, audit, open };
    },
  });
  const stamp = (iso: string) =>
    new Date(iso).toLocaleString('en-IN', { timeZone: zone });
  if (!q.data || q.error) return <Pending query={q} />;
  const { sales, week, room, audit, open } = q.data;
  const chart = series(start, to, (week ?? sales).daily);
  const count = sales.orders.reduce((n, r) => n + r.count, 0);
  const enabled = room.filter((t) => t.status !== 'DISABLED');
  return (
    <div className="space-y-5">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget),
            from = value(data, 'from'),
            to = value(data, 'to');
          const diff = Date.parse(to) - Date.parse(from);
          if (!Number.isFinite(diff) || diff < 0 || diff > 365 * 86400000) {
            warn(true);
            return;
          }
          warn(false);
          set({ from, to });
        }}
      >
        <Field
          key={'from' + from}
          type="date"
          name="from"
          label="From"
          defaultValue={from}
          max="9999-12-31"
        />
        <Field
          key={'to' + to}
          type="date"
          name="to"
          label="To"
          defaultValue={to}
          max="9999-12-31"
        />
        <Button>Apply dates</Button>
        <Button
          type="reset"
          variant="outline"
          onClick={() => {
            set(undefined);
            warn(false);
          }}
        >
          Today
        </Button>
        <Button type="button" variant="outline" onClick={() => q.refetch()}>
          Refresh
        </Button>
      </form>
      {invalid && <p role="alert">Choose 1 to 366 consecutive days.</p>}
      <p className="text-sm text-muted">
        {filter ? from + ' – ' + to : 'Today · ' + today} · {zone} ·{' '}
        {live ? 'Live updates' : 'Polling for updates'}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Recorded sales', inr(sales.revenue)],
          ['Orders placed', String(count)],
          ['Average paid bill', inr(sales.averageBill)],
          [
            'Occupied now',
            enabled.filter((t) => t.status === 'OCCUPIED').length +
              ' / ' +
              enabled.length,
          ],
        ].map(([name, n], i) => (
          <Card
            key={name}
            className={
              'min-w-0 p-5 ' + (i === 0 ? 'bg-primary text-white' : '')
            }
          >
            <h2 className="text-sm font-semibold">{name}</h2>
            <p className="mt-2 break-words text-2xl font-bold tabular-nums">
              {n}
            </p>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Card className="min-w-0 p-5">
          <h2 className="text-lg font-bold">Daily sales (₹)</h2>
          <p className="text-sm text-muted">
            {start} – {to} · {zone}
          </p>
          {(week ?? sales).paidBills ? (
            <>
              <div className="mt-4 h-56 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chart}>
                    <CartesianGrid vertical={false} strokeDasharray="4 4" />
                    <XAxis
                      dataKey="day"
                      tickFormatter={(day) => day.slice(5)}
                      fontSize={11}
                    />
                    <YAxis width={55} fontSize={11} />
                    <Tooltip
                      formatter={(v) => ['₹' + Number(v).toFixed(2), 'Sales']}
                    />
                    <Area
                      type="linear"
                      dataKey="value"
                      dot={chart.length < 15}
                      strokeWidth={3}
                      stroke="#0f766e"
                      fill="#ccfbf1"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <details>
                <summary>Daily amounts</summary>
                {chart.map((r) => (
                  <p key={r.day}>
                    {r.day} · {inr(r.amount)}
                  </p>
                ))}
              </details>
            </>
          ) : (
            <p className="py-12 text-muted">
              No payments in this chart period.
            </p>
          )}
        </Card>
        <Card>
          <h2 className="text-lg font-bold">Payment methods</h2>
          <p className="text-sm text-muted">{sales.paidBills} paid bills</p>
          {[
            'CASH',
            'UPI',
            ...sales.methods
              .filter((m) => !['CASH', 'UPI'].includes(m.method))
              .map((m) => m.method),
          ].map((method) => (
            <Row key={method}>
              <span>{method}</span>
              <strong>
                {inr(
                  sales.methods.find((m) => m.method === method)?.amount ??
                    '0.00',
                )}
              </strong>
            </Row>
          ))}
          <p className="text-sm">
            Outstanding now · {inr(sales.outstanding)} ({sales.openBills})
          </p>
        </Card>
      </div>
      <Card>
        <h2 className="text-lg font-bold">Popular dishes</h2>
        <p className="text-sm text-muted">
          Units sold and item totals before tax and discounts
        </p>
        {!sales.top.length && (
          <p className="mt-4">No recorded sales for these dates.</p>
        )}
        {sales.top.map((d, i) => (
          <Row key={d.name}>
            <span className="rounded-full bg-teal-50 px-3 py-1 text-accent">
              {i + 1}
            </span>
            <strong className="min-w-0 flex-1 break-words">{d.name}</strong>
            <span>{d.quantity} sold</span>
            <span>{inr(d.revenue)}</span>
          </Row>
        ))}
      </Card>
      <Card>
        <h2 className="text-lg font-bold">
          Unsettled orders now ({open.length})
        </h2>
        {open.length === 0 ? (
          <p className="text-muted">All orders settled.</p>
        ) : (
          open.map((o) => (
            <Row key={o.id}>
              <strong className="min-w-0 break-words">
                {o.tableName} · #{o.number}
              </strong>
              <span>{o.status}</span>
              <span>{inr(o.total)}</span>
            </Row>
          ))
        )}
      </Card>
      {detailed && (
        <>
          <Card className="min-w-0">
            <h2 className="text-lg font-bold">Order history</h2>
            <p className="text-sm text-muted">
              Latest 100 orders placed in the selected period · {zone}
            </p>
            {sales.history.length ? (
              <Table
                columns={['Order', 'Table', 'Status', 'Placed', 'Total']}
                label="Order history"
              >
                {sales.history.map((o) => (
                  <tr
                    key={o.number}
                    className="border-t border-border [&_td]:py-3 [&_td]:pr-4"
                  >
                    <td>{o.number}</td>
                    <td>{o.tableName}</td>
                    <td>{o.status}</td>
                    <td>{stamp(o.createdAt)}</td>
                    <td>{inr(o.total)}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <p>No orders for these dates.</p>
            )}
          </Card>
          <Card>
            <h2 className="text-lg font-bold">Recent activity</h2>
            <p className="text-sm text-muted">
              Latest 100 events across all dates · {zone}
            </p>
            {!audit.length && <p>No activity yet.</p>}
            {audit.map((a) => (
              <Row key={a.id}>
                <span className="min-w-0 break-words">
                  {a.action.replaceAll('_', ' ')} ·{' '}
                  {a.actor?.email ?? 'Guest or system'}
                </span>
                <time>{stamp(a.createdAt)}</time>
              </Row>
            ))}
          </Card>
        </>
      )}
    </div>
  );
}

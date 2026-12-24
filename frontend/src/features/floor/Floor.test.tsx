import { FirstOrders } from './FirstOrders';
import { afterEach, it, expect, vi } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Queue, Ticket, Calls, type Tools } from './Orders';
import { reset } from '@/lib/api';
import { Manual } from './Manual';
import { forTable, type Snapshot, type Order } from './api';

const order: Order = {
  id: 'o',
  sessionId: 's',
  tableName: 'Garden',
  number: '1',
  createdAt: '2026-12-15T12:00:00Z',
  items: [{ quantity: 1, name: 'Chai', lineTotal: '30.00' }],
  status: 'PENDING',
  total: '30.00',
  notes: 'Less sugar',
};
const data: Snapshot = {
  tables: [
    {
      name: 'Garden',
      id: 't',
      capacity: 4,
      status: 'OCCUPIED',
      session: { id: 's', expiresAt: '2099-01-01T00:00:00Z' },
    },
  ],
  bills: [],

  orders: [order],
  requests: [
    {
      id: 'r',
      sessionId: 's',
      tableName: 'Garden',
      kind: 'WATER',
      createdAt: order.createdAt,
    },
  ],
};
const tools: Tools = {
  zone: 'Asia/Kolkata',
  readOnly: false,
  act: vi.fn(async () => true),
  inspect: vi.fn(),
  reject: vi.fn(),
};
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it('matches orders and requests by session rather than table name', () => {
  expect(forTable(data, data.tables[0]).orders).toHaveLength(1);
  expect(forTable(data, { ...data.tables[0], session: null })).toEqual({
    orders: [],
    calls: [],
    bill: undefined,
  });
});
it('limits order transitions to the active stage', async () => {
  const user = userEvent.setup();
  render(
    <Queue
      rows={[
        order,
        { ...order, id: 'ready', status: 'READY' },
        { ...order, id: 'done', status: 'SERVED' },
      ]}
      tools={tools}
    />,
  );
  expect(screen.getByText(/Less sugar/)).toBeTruthy();
  await user.click(screen.getByText('Confirm'));
  expect(tools.act).toHaveBeenCalledWith('orders/o/confirm');
  await user.click(screen.getByText('Active 1'));
  expect(screen.queryByText('Reject')).toBeNull();
  await user.click(screen.getByText('Mark served'));
  expect(tools.act).toHaveBeenCalledWith('orders/ready/serve');
  await user.click(screen.getByText('Served 1'));
  expect(screen.queryByText('Mark served')).toBeNull();
});
it('hides all write controls on a cashier ticket', () => {
  render(<Ticket row={order} tools={{ ...tools, readOnly: true }} detail />);
  expect(screen.queryByRole('button')).toBeNull();
});
it('does not offer a second acknowledgement', async () => {
  render(
    <Calls
      rows={[{ ...data.requests[0], acknowledgedAt: order.createdAt }]}
      act={tools.act}
    />,
  );
  expect(screen.queryByText('Acknowledge')).toBeNull();
  await userEvent.click(screen.getByText('Resolve'));
  expect(tools.act).toHaveBeenCalledWith('requests/r/resolve');
});
it('reuses the manual order ID on retry and never submits a total', async () => {
  reset({ accessToken: 'test', refreshToken: 'x'.repeat(43) });
  const client = new QueryClient();
  const dish = {
    id: crypto.randomUUID(),
    name: 'Chai',
    price: '30.00',
    available: true,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ items: [dish], hasMore: false })),
  );
  const act = vi
    .fn<(...args: [string, unknown?]) => Promise<boolean>>()
    .mockResolvedValue(false);
  try {
    render(
      <QueryClientProvider client={client}>
        <Manual
          data={data}
          scope={['t', 'u']}
          initial="s"
          act={act}
          done={vi.fn()}
        />
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add Chai' }));
    await user.type(
      screen.getByLabelText('Kitchen notes (optional)'),
      'Less sugar',
    );
    await user.click(screen.getByText('Submit manual order'));
    await user.click(screen.getByText('Submit manual order'));
    expect(act.mock.calls[0]).toEqual([
      'orders',
      {
        sessionId: 's',
        requestId: expect.any(String),
        items: [{ menuItemId: dish.id, quantity: 1, expectedPrice: '30.00' }],
        notes: 'Less sugar',
      },
    ]);
    expect(act.mock.calls[1]).toEqual(act.mock.calls[0]);
  } finally {
    reset();
    vi.unstubAllGlobals();
    client.clear();
  }
});

it('offers explicit delivery and cancellation for priced water', async () => {
  const act = vi.fn();
  render(
    <Calls rows={[{ ...data.requests[0], waterPrice: '12.50' }]} act={act} />,
  );
  await userEvent.click(
    screen.getByRole('button', { name: /Delivered - charge.*12.50/ }),
  );
  expect(act).toHaveBeenCalledWith('requests/r/resolve');
  await userEvent.click(screen.getByText('Cancel without charge'));
  expect(act).toHaveBeenCalledWith('requests/r/cancel-water');
});

it('requires matching each device separately before accepting a first order or join', async () => {
  const user = userEvent.setup();
  const act = vi.fn(async () => true);
  const client = new QueryClient({
    defaultOptions: { queries: { enabled: false } },
  });
  const common = {
    table: { name: 'Garden' },
    submittedAt: order.createdAt,
    expiresAt: order.createdAt,
    items: order.items,
    total: order.total,
  };
  client.setQueryData(['demo', 'floor', 'verification'], {
    pending: [
      { ...common, id: 'one', reference: 'A1234567', joining: false },
      { ...common, id: 'two', reference: 'F1234567', joining: true },
    ],
  });
  render(
    <QueryClientProvider client={client}>
      <FirstOrders scope={['demo']} zone={tools.zone} act={act} />
    </QueryClientProvider>,
  );
  const accept = screen.getByRole('button', { name: 'Accept Order' });
  const join = screen.getByRole('button', { name: 'Approve device' });
  const [first, second] = screen.getAllByLabelText(/Guest present/);
  await user.click(accept);
  expect(act).not.toHaveBeenCalled();
  await user.click(first);
  await user.click(join);
  expect(act).not.toHaveBeenCalled();
  await user.click(accept);
  expect(act).toHaveBeenCalledWith('first-orders/one/approve', {
    present: true,
  });
  await user.click(second);
  await user.click(accept);
  expect(act).toHaveBeenCalledTimes(1);
  await user.click(join);
  expect(act).toHaveBeenLastCalledWith('first-orders/two/approve', {
    present: true,
  });
});

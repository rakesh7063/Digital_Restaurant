import { z } from 'zod';
import { staff } from '@/lib/api';

const uuid = z.uuid();
const money = z.string().regex(/^\d+\.\d{2}$/);
export const table = z.object({
  id: uuid,
  name: z.string(),
  capacity: z.number(),
  status: z.enum(['AVAILABLE', 'OCCUPIED', 'DISABLED']),
  session: z
    .object({
      id: uuid,
      expiresAt: z.string(),
      bill: z.object({ paidAt: z.string().nullable() }).nullish(),
    })
    .nullable(),
});
const dish = z.object({
  id: uuid,
  name: z.string(),
  price: money,
  available: z.boolean(),
});
const order = z.object({
  id: uuid,
  sessionId: uuid,
  tableName: z.string(),
  number: z.string(),
  createdAt: z.string(),
  status: z.enum(['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'SERVED']),
  total: money,
  notes: z.string().nullish(),
  manual: z.boolean().optional(),
  items: z.array(
    z.object({ name: z.string(), quantity: z.number(), lineTotal: money }),
  ),
});
const request = z.object({
  waterPrice: money.optional(),
  id: uuid,
  sessionId: uuid,
  tableName: z.string(),
  kind: z.enum(['WAITER', 'BILL', 'WATER']),
  createdAt: z.string(),
  acknowledgedAt: z.string().nullish(),
});
const bill = z.object({
  id: uuid,
  sessionId: uuid,
  number: z.string(),
  total: money,
});

export type Table = z.infer<typeof table>;
export type Dish = z.infer<typeof dish>;
export type Order = z.infer<typeof order>;
export type Service = z.infer<typeof request>;
export async function pages<T>(path: string, item: z.ZodType<T>) {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const response = await staff(
      path + '?limit=100&page=' + page,
      z.object({ items: z.array(item), hasMore: z.boolean() }),
    );
    rows.push(...response.items);
    if (!response.hasMore) return rows;
  }
}
export const menu = () => pages('menu/items', dish);
export async function loadFloor() {
  const [tables, orders, requests, bills] = await Promise.all([
    pages('tables', table),
    staff('orders', order.array()),
    staff('requests', request.array()),
    staff('bills', bill.array()),
  ]);
  return { tables, orders, requests, bills };
}
export type Snapshot = Awaited<ReturnType<typeof loadFloor>>;
export function forTable(data: Snapshot, table: Table) {
  const id = table.session?.id;
  return {
    orders: data.orders.filter((row) => row.sessionId === id),
    calls: data.requests.filter((row) => row.sessionId === id),
    bill: data.bills.find((row) => row.sessionId === id),
  };
}
export const stages = {
  PENDING: 'New',
  CONFIRMED: 'Confirmed',
  PREPARING: 'Preparing',
  READY: 'Ready',
  SERVED: 'Served',
};
export const kinds = {
  WAITER: 'Waiter requested',
  BILL: 'Bill requested',
  WATER: 'Water requested',
};
export const clock = (iso: string, zone: string) =>
  new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zone,
  });
export type Action = (path: string, body?: unknown) => Promise<boolean>;

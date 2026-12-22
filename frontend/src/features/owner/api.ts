import { inr } from '@/lib/money';
import { z } from 'zod';
import { staff } from '@/lib/api';
import { pages, table } from '../floor/api';
const str = z.string(),
  money = str.regex(/^\d+\.\d{2}$/);
const category = z.object({ id: z.uuid(), name: str });
const dish = category.extend({
  preparationMinutes: z.number().optional(),
  displayOrder: z.number().optional(),
  categoryId: z.uuid(),
  price: money,
  available: z.boolean(),
  description: str.nullish(),
  dietary: z.enum(['UNKNOWN', 'VEGETARIAN', 'NON_VEGETARIAN']).optional(),
  sizes: z.array(z.object({ name: z.string(), price: money })).optional(),
  extras: z.array(z.object({ name: z.string(), price: money })).optional(),
  imageUrl: str.optional(),
});
const member = z.object({
  id: z.uuid(),
  displayName: str,
  mobile: str.nullish(),
  joinedAt: str.optional(),
  email: str,
  active: z.boolean(),
  roles: str.array(),
});
const profile = category.extend({
  address: str.optional(),
  logoUrl: str.optional(),
  timeZone: str,
});
const rates = z.object({
  waterPrice: money.optional(),
  taxBps: z.number(),
  discountBps: z.number(),
});
export const inventory = async () => {
  const [categories, dishes] = await Promise.all([
    pages('menu/categories', category),
    pages('menu/items', dish),
  ]);
  return { categories, dishes };
};
export const tables = () => pages('tables', table);
export const roster = () => pages('staff', member);
export const settings = async () => {
  const [restaurant, billing, contact] = await Promise.all([
    staff('restaurant', profile),
    staff('restaurant/billing', rates),
    staff(
      'staff/me',
      z.object({
        fullName: str.nullable(),
        mobile: str.nullable(),
        email: str,
      }),
    ),
  ]);
  return { restaurant, billing, contact };
};
const sales = z.object({
  revenue: money,
  averageBill: money,
  paidBills: z.number(),
  openBills: z.number(),
  outstanding: money,
  orders: z.object({ status: str, count: z.number() }).array(),
  daily: z.object({ day: str, amount: money }).array(),
  methods: z.object({ method: str, count: z.number(), amount: money }).array(),
  top: z
    .object({
      name: str,
      revenue: money,
      quantity: z.number(),
      unitPrice: money.optional(),
      priceVaries: z.boolean().optional(),
    })
    .array(),
  history: z
    .object({
      number: str,
      tableName: str,
      status: str,
      total: money,
      createdAt: str,
    })
    .array(),
});
const audit = z.object({
  id: str,
  action: str,
  createdAt: str,
  actor: z.object({ email: str }).nullable(),
});
export const report = (from: string, to: string) =>
  staff('reports/sales?local=1&from=' + from + '&to=' + to, sales);
export const currentOrders = () =>
  staff(
    'orders',
    z
      .object({
        id: str,
        number: str,
        tableName: str,
        status: str,
        total: money,
      })
      .array(),
  );
export const activity = () => staff('reports/audit', audit.array());
export const qrPreview = z
  .object({
    image: str.startsWith('data:image/png;base64,'),
    url: z.url({ protocol: /^https?$/ }),
  })
  .transform(({ image, url }) => ({ image, origin: new URL(url).origin }));
export const qr = (id: string) => staff('tables/' + id + '/qr', qrPreview);
export type Props = {
  scope: string[];
  path: string;
  owner: boolean;
  zone: string;
};
export function shift(day: string, n: number) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
}
export function series(
  from: string,
  to: string,
  rows: z.infer<typeof sales>['daily'],
) {
  const values = new Map(rows.map((r) => [r.day, r.amount]));
  return Array.from(
    { length: (Date.parse(to) - Date.parse(from)) / 86400000 + 1 },
    (_, i) => {
      const day = shift(from, i);
      const amount = values.get(day) ?? '0.00';
      return { day, amount, value: Number(amount) };
    },
  );
}

export function dishPrice(d: z.infer<typeof sales>['top'][number]) {
  return d.unitPrice && !d.priceVaries ? inr(d.unitPrice) : '—';
}

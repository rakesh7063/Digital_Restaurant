import { z } from 'zod';
import { staff } from '@/lib/api';
import { pages } from '../floor/api';
export const path = 'admin/restaurants';
export const states = [
  'NONE',
  'TRIAL',
  'ACTIVE',
  'EXPIRED',
  'CANCELLED',
] as const;
const text = z.string(),
  count = z.number().int().nonnegative();
export const restaurant = z.object({
  id: z.uuid(),
  slug: text,
  logoUrl: text.nullish(),
  name: text,
  plan: text,
  enabled: z.boolean(),
  subscription: z.enum(states),
  trialEnd: text.nullable(),
  adminVersion: count,
  createdAt: text,
});
export type Restaurant = z.infer<typeof restaurant>;
const summary = z.object({
  total: count,
  active: count,
  suspended: count,
  trials: count,
  expired: count,
  subscribed: count,
  asOf: text,
});
const detail = restaurant.extend({
  owners: z.array(
    z.object({
      email: text,
      fullName: text.nullish(),
      mobile: text.nullish(),
      active: z.boolean(),
    }),
  ),
  audit: z.array(
    z.object({
      action: text,
      createdAt: text,
      actor: z.object({ email: text }).nullable(),
    }),
  ),
});
export async function directory() {
  const [rows, stats] = await Promise.all([
    pages(path, restaurant),
    staff(path + '/summary', summary),
  ]);
  return { rows, stats };
}
export const load = (id: string) => staff(path + '/' + id, detail);
export const status = (row: Restaurant, day: string) =>
  row.subscription === 'TRIAL' && row.trialEnd && row.trialEnd < day
    ? 'EXPIRED'
    : row.subscription;
export function select(
  rows: Restaurant[],
  term: string,
  filter: string,
  sort: string,
  day: string,
) {
  const search = term.trim().toLowerCase();
  return rows
    .filter(
      (r) =>
        (r.name + ' ' + r.slug).toLowerCase().includes(search) &&
        (!filter ||
          (filter === 'enabled'
            ? r.enabled
            : filter === 'suspended'
              ? !r.enabled
              : status(r, day) === filter)),
    )
    .sort((a, b) =>
      sort === 'new'
        ? b.createdAt.localeCompare(a.createdAt)
        : sort === 'old'
          ? a.createdAt.localeCompare(b.createdAt)
          : sort === 'plan'
            ? a.plan.localeCompare(b.plan)
            : sort === 'status'
              ? Number(b.enabled) - Number(a.enabled)
              : a.name.localeCompare(b.name),
    );
}

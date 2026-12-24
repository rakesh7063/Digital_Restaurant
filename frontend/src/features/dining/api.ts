import { randomId } from '@/lib/randomId';
import { z } from 'zod';
import { ApiError, request } from '@/lib/api';
const code = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);
const uuid = z.uuid();
const money = z.string().regex(/^\d+\.\d{2}$/);
const quote = z.string().regex(/^[a-f0-9]{64}$/);
const item = z.object({
  name: z.string(),
  quantity: z.number(),
  lineTotal: money,
  unitPrice: money,
});
const cart = z.object({
  estimatedTotal: money.optional(),
  discount: money.optional(),
  tax: money.optional(),
  count: z.number(),
  subtotal: money,
  quote: quote.optional(),
  items: item
    .extend({
      menuItemId: uuid,
      available: z.boolean(),
      lineId: uuid.optional(),
      size: z.string().optional(),
      extras: z.string().array().optional(),
    })
    .array(),
});
const ticket = z.object({
  id: uuid,
  sessionId: uuid,
  number: z.string(),
  items: item.array(),
  total: money,
});
const order = ticket.extend({
  createdAt: z.string().optional(),
  notes: z.string().nullish(),
  rejectionReason: z.string().nullish(),
  status: z.enum([
    'PENDING',
    'CONFIRMED',
    'PREPARING',
    'READY',
    'SERVED',
    'REJECTED',
  ]),
});
export const bill = ticket.extend({
  tableName: z.string().optional(),
  googleReviewUrl: z.string().optional(),
  createdAt: z.string().optional(),
  subtotal: money.optional(),
  discount: money.optional(),
  tax: money.optional(),
  status: z.enum(['OPEN', 'PAID']),
  payment: z.object({ method: z.enum(['CASH', 'UPI', 'CARD']) }).nullable(),
});
export const menu = z.object({
  address: z.string().optional(),
  logoUrl: z.string().optional(),
  waterPrice: money.optional(),
  restaurantName: z.string(),
  tableName: z.string(),
  available: z.boolean(),
  categories: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      items: z.array(
        z.object({
          id: uuid,
          name: z.string(),
          price: money,
          available: z.boolean(),
          description: z.string().nullish(),
          rating: z.number().nullish(),
          ratingCount: z.number().optional(),
          topRated: z.boolean().optional(),
          bestSeller: z.boolean().optional(),
          dietary: z
            .enum(['UNKNOWN', 'VEGETARIAN', 'NON_VEGETARIAN'])
            .optional(),
          sizes: z
            .array(z.object({ name: z.string(), price: money }))
            .optional(),
          extras: z
            .array(z.object({ name: z.string(), price: money }))
            .optional(),
          imageUrl: z.string().optional(),
        }),
      ),
    }),
  ),
});
const session = z.object({
  sessionId: uuid,
  restaurantId: uuid,
  tableId: uuid,
  expiresAt: z.string(),
  tableName: z.string(),
  restaurantName: z.string(),
});
const active = session.extend({
  draft: z.boolean().optional(),
  accessKey: code.optional(),
  token: code,
  feedbackToken: z.string().optional(),
});
const visit = z.object({
  scope: uuid,
  code,
  slug: z.string().optional(),
  active: active.optional(),
});
export type Visit = z.infer<typeof visit>;
export type Cart = z.infer<typeof cart>;
export type Menu = z.infer<typeof menu>;
export type Order = z.infer<typeof order>;
export type Bill = z.infer<typeof bill>;
export { inr } from '@/lib/money';
const key = 'dining:active';
export function restore() {
  try {
    return visit.parse(JSON.parse(sessionStorage.getItem(key) ?? 'null'));
  } catch {
    return null;
  }
}
export function save(value: Visit) {
  sessionStorage.setItem(key, JSON.stringify(value));
}
export function forget() {
  const old = restore();
  if (old?.active) sessionStorage.removeItem('attempt:' + old.active.sessionId);
  sessionStorage.removeItem(key);
}
export function scan(raw: string, slug?: string) {
  const prior = restore();
  if (prior?.code !== raw || prior?.slug !== slug) forget();
  if (
    slug !== undefined &&
    (slug.length > 63 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
  )
    return false;
  if (!code.safeParse(raw).success) return false;
  if (!restore()) save({ slug, code: raw, scope: randomId() });
  return true;
}
export async function begin(v: Visit, joining = false) {
  const browser = localStorage.getItem('dining-browser') || randomId();
  localStorage.setItem('dining-browser', browser);
  const result = await request('dining/drafts', active, 'POST', {
    browser,
    joining,
    slug: v.slug,
    code: v.code,
  });
  return { ...v, scope: randomId(), active: result };
}
export function browse(v: Visit) {
  return request('dining/menu', menu, 'POST', { slug: v.slug, code: v.code });
}
const first = z.object({
  status: z.enum(['DRAFT', 'PENDING', 'REJECTED', 'EXPIRED', 'APPROVED']),
  reference: z.string(),
  joining: z.boolean(),
  expiresAt: z.string(),
  orderId: uuid.nullable(),
  reason: z.string().nullable(),
  total: z.string(),
  basket: cart.nullable(),
});
type Live = Awaited<ReturnType<typeof liveVisit>>;
export async function readVisit(
  s: z.infer<typeof active>,
): Promise<
  Live & { first?: z.infer<typeof first>; approved?: z.infer<typeof active> }
> {
  if (!s.draft) return liveVisit(s);
  const row = await request('dining/drafts', first, 'GET', undefined, s.token);
  const approved =
    row.status === 'APPROVED'
      ? await request(
          'dining/access',
          session.extend({ feedbackToken: z.string() }),
          'GET',
          undefined,
          s.accessKey,
        )
      : undefined;
  return {
    first: row,
    approved: approved ? { ...approved, token: s.accessKey! } : undefined,
    current: s,
    basket: row.basket ?? { items: [], count: 0, subtotal: '0.00' },
    orders: [],
    requests: [],
    bill: undefined,
  };
}
async function liveVisit(s: z.infer<typeof active>) {
  const get = <T>(path: string, schema: z.ZodType<T>) =>
    request('dining/' + path, schema, 'GET', undefined, s.token);
  const [current, basket, orders, bills, requests] = await Promise.all([
    get('session', session),
    get('cart', cart),
    get('orders', order.array()),
    get('bills', bill.array()),
    get(
      'requests',
      z
        .object({
          kind: z.string(),
          waterPrice: money.optional(),
          acknowledgedAt: z.string().nullish(),
        })
        .array(),
    ),
  ]);
  if (
    current.sessionId !== s.sessionId ||
    current.restaurantId !== s.restaurantId ||
    current.tableId !== s.tableId ||
    [...orders, ...bills].some((row) => row.sessionId !== s.sessionId)
  )
    throw new ApiError(401);
  return { current, basket, orders, bill: bills.at(0), requests };
}

export type Selection = {
  replaceLineId?: string;
  quote?: string;
  size?: string;
  extras?: string[];
  lineId?: string;
};
export function change(
  token: string,
  id: string,
  quantity: number,
  selection?: Selection,
  draft = false,
) {
  const path = draft ? 'dining/drafts/cart/' : 'dining/cart/';
  return request(
    !quantity && selection?.lineId
      ? path + 'lines/' + selection.lineId
      : path + 'items/' + id,
    cart,
    quantity ? 'PUT' : 'DELETE',
    quantity
      ? {
          quantity,
          size: selection?.size,
          extras: selection?.extras,
          replaceLineId: selection?.replaceLineId,
          quote: selection?.quote,
        }
      : undefined,
    token,
  );
}
export function call(token: string, kind: string, expectedPrice?: string) {
  return request(
    'dining/requests',
    z.unknown(),
    'POST',
    { kind, expectedPrice },
    token,
  );
}
const pending = z.object({
  requestId: uuid,
  quote,
  notes: z.string().trim().min(1).max(300).optional(),
});
export function attempt(sessionId: string) {
  const value = sessionStorage.getItem('attempt:' + sessionId);
  return value ? pending.parse(JSON.parse(value)) : null;
}
export async function submit(
  s: z.infer<typeof active>,
  currentQuote?: string,
  notes?: string,
) {
  const key = 'attempt:' + s.sessionId;
  const input =
    attempt(s.sessionId) ??
    pending.parse({
      requestId: randomId(),
      quote: currentQuote,
      notes: notes?.trim() || undefined,
    });
  sessionStorage.setItem(key, JSON.stringify(input));
  try {
    if (s.draft) {
      const row = await request(
        'dining/drafts/submit',
        z.object({ id: uuid }),
        'POST',
        input,
        s.token,
      );
      sessionStorage.removeItem(key);
      return row;
    }
    const result = await request(
      'dining/orders',
      order,
      'POST',
      input,
      s.token,
    );
    if (result.sessionId !== s.sessionId) throw new ApiError(401);
    sessionStorage.removeItem(key);
    return result;
  } catch (error) {
    if (error instanceof ApiError && [400, 404, 409].includes(error.status))
      sessionStorage.removeItem(key);
    throw error;
  }
}

export async function confirmPaidReceipt(
  token: string,
  expected: Bill,
  closed = false,
) {
  if (closed) {
    const { bill: row } = await request(
      'feedback/receipt',
      z.object({ bill }),
      'POST',
      { token },
    );
    return (
      row.id === expected.id &&
      row.sessionId === expected.sessionId &&
      row.status === 'PAID' &&
      row.total === expected.total
    );
  }
  const rows = await request(
    'dining/bills',
    bill.array(),
    'GET',
    undefined,
    token,
  );
  return rows.some(
    (row) =>
      row.id === expected.id &&
      row.sessionId === expected.sessionId &&
      row.status === 'PAID' &&
      row.total === expected.total,
  );
}

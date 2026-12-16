import { z } from 'zod';
import { staff } from '@/lib/api';
import { loadFloor, forTable, type Order } from '../floor/api';
const money = z.string().regex(/^\d+\.\d{2}$/);
export const billSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  number: z.string(),
  tableName: z.string(),
  createdAt: z.string(),
  paidAt: z.string().nullable(),
  status: z.enum(['OPEN', 'PAID']),
  total: money,
  subtotal: money,
  tax: money,
  discount: money,
  payment: z
    .object({
      method: z.enum(['CASH', 'UPI', 'CARD']),
      reference: z.string().nullish(),
    })
    .nullable(),
  items: z.array(
    z.object({
      name: z.string(),
      quantity: z.number().int().positive(),
      unitPrice: money,
      lineTotal: money,
    }),
  ),
});
export type Bill = z.infer<typeof billSchema>;
export const eligible = (orders: Order[]) =>
  orders.length > 0 && orders.every((o) => o.status === 'SERVED');
export async function billingData(id?: string) {
  const floor = await loadFloor();
  const sessions = floor.tables.flatMap((t) =>
    t.session
      ? [
          {
            id: t.session.id,
            name: t.name,
            paid: !!t.session.bill?.paidAt,
            ...forTable(floor, t),
          },
        ]
      : [],
  );
  const selected = sessions.find((t) => t.id === id);
  const bill = selected?.bill
    ? await staff('bills/' + selected.bill.id, billSchema)
    : id
      ? (await staff('bills/session/' + id, billSchema.array()))[0]
      : undefined;
  if (bill && bill.sessionId !== id)
    throw Error('This bill belongs to a different session.');
  return { sessions, selected, bill };
}
export type Action = (path: string, body?: unknown) => Promise<void>;

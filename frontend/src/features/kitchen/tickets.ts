import { z } from 'zod';
import { staff } from '@/lib/api';

export const stages = ['CONFIRMED', 'PREPARING', 'READY'] as const;
const status = z.enum(stages);
const instant = z.iso.datetime({ offset: true });
const ticket = z.object({
  id: z.uuid(),
  orderId: z.uuid(),
  number: z.string(),
  tableName: z.string(),
  status,
  createdAt: instant,
  startedAt: instant.nullish(),
  readyAt: instant.nullish(),
  notes: z.string().nullish(),
  items: z.array(
    z.object({ name: z.string(), quantity: z.number().int().positive() }),
  ),
});
export type Ticket = z.infer<typeof ticket>;
export type Stage = Ticket['status'];
export const loadTickets = () => staff('kitchen/tickets', ticket.array());
export function advance(row: Ticket) {
  if (row.status === 'READY') throw Error('This ticket is awaiting service.');
  const start = row.status === 'CONFIRMED';
  return staff(
    'kitchen/tickets/' + row.id + (start ? '/start' : '/ready'),
    z.object({
      id: z.literal(row.id),
      orderId: z.literal(row.orderId),
      status: z.literal(start ? 'PREPARING' : 'READY'),
    }),
    'POST',
  );
}
export function elapsed(iso: string, now: number) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(iso)) / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return [Math.floor(seconds / 60), seconds % 60].map(pad).join(':');
}
export function stageClock(row: Ticket) {
  if (row.status === 'PREPARING' && row.startedAt)
    return { label: 'Preparing', since: row.startedAt };
  if (row.status === 'READY' && row.readyAt)
    return { label: 'Ready for', since: row.readyAt };
  return {
    label: row.status === 'CONFIRMED' ? 'Waiting' : 'Ticket age',
    since: row.createdAt,
  };
}

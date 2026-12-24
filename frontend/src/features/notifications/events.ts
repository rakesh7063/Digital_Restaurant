import { z } from 'zod';
import { staff } from '@/lib/api';
const notification = z.object({
  id: z.uuid(),
  kind: z.string(),
  createdAt: z.string(),
  tableName: z.string().optional(),
});
export type ServiceEvent = z.infer<typeof notification>;
export const recent = () => staff('notifications', notification.array());

const floor = ['WAITER'],
  counter = ['CASHIER'],
  kitchen = ['KITCHEN_STAFF'];
type Cue = { label: string; roles: string[]; notes: number[] };
export const cues: Record<string, Cue> = {
  REQUEST_WAITER: { label: 'Waiter called', roles: floor, notes: [880, 660] },
  REQUEST_WATER: {
    label: 'Water requested',
    roles: floor,
    notes: [587, 784, 988],
  },
  REQUEST_BILL: {
    label: 'Bill requested',
    roles: [...floor, ...counter],
    notes: [1047, 1047, 784],
  },
  FIRST_REQUEST: {
    label: 'Verify guest at table',
    roles: floor,
    notes: [523, 784, 1047],
  },
  ORDER_PLACED: { label: 'New order', roles: floor, notes: [523, 659] },
  ORDER_CONFIRMED: {
    label: 'New kitchen ticket',
    roles: kitchen,
    notes: [659, 880, 1319],
  },
  FOOD_READY: {
    label: 'Ready to serve',
    roles: floor,
    notes: [784, 988, 1175, 1568],
  },
  ORDER_SERVED: {
    label: 'Dish served',
    roles: [...floor, ...counter],
    notes: [784, 523],
  },
  ORDER_REJECTED: {
    label: 'Order rejected',
    roles: floor,
    notes: [587, 440, 330],
  },
  BILL_ISSUED: { label: 'Bill issued', roles: counter, notes: [988, 784, 988] },
  PAYMENT_RECORDED: {
    label: 'Payment recorded',
    roles: [...counter, ...floor],
    notes: [659, 784, 1047],
  },
};
export function relevant(kind: string, roles: string[]) {
  const cue = cues[kind];
  return (
    !!cue &&
    roles.some(
      (r) =>
        r === 'RESTAURANT_OWNER' || r === 'MANAGER' || cue.roles.includes(r),
    )
  );
}
// REST returns newest first. The first successful read establishes a silent baseline.
export function tracker() {
  let seen: Set<string> | undefined;
  return (rows: ServiceEvent[]) => {
    const previous = seen;
    seen = new Set(
      [...rows.map((r) => r.id), ...(previous ?? [])].slice(0, 150),
    );
    return previous ? rows.filter((r) => !previous.has(r.id)).reverse() : [];
  };
}

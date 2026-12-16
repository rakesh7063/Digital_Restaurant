import { expect, it } from 'vitest';
import { tracker, relevant, cues, type ServiceEvent } from './events';
function event(id: string): ServiceEvent {
  return {
    id,
    kind: 'REQUEST_WAITER',
    createdAt: '2026-12-16T03:00:00Z',
    tableName: 'Garden 1',
  };
}
it('keeps initial history silent and deduplicates polling and reconnect snapshots', () => {
  const read = tracker();
  expect(read([event('a')])).toEqual([]);
  expect(read([event('c'), event('b'), event('a')])).toEqual([
    event('b'),
    event('c'),
  ]);
  expect(read([event('b'), event('a')])).toEqual([]);
  expect(read([event('c'), event('b'), event('a')])).toEqual([]);
});
it('alerts on the first request after an empty startup', () => {
  const read = tracker();
  read([]);
  expect(read([event('a')])).toHaveLength(1);
});
it('uses different note patterns for each supported action', () => {
  const patterns = Object.values(cues).map((cue) => cue.notes.join(','));
  expect(new Set(patterns).size).toBe(patterns.length);
});
it('routes service, kitchen and counter events to the correct roles', () => {
  for (const kind of [
    'REQUEST_WAITER',
    'REQUEST_WATER',
    'REQUEST_BILL',
    'ORDER_PLACED',
    'FOOD_READY',
    'ORDER_SERVED',
  ])
    expect(relevant(kind, ['WAITER'])).toBe(true);
  expect(relevant('REQUEST_BILL', ['CASHIER'])).toBe(true);
  expect(relevant('REQUEST_WAITER', ['CASHIER'])).toBe(false);
  expect(relevant('ORDER_CONFIRMED', ['KITCHEN_STAFF'])).toBe(true);
  expect(relevant('PAYMENT_RECORDED', ['KITCHEN_STAFF'])).toBe(false);
  expect(relevant('REQUEST_BILL', ['KITCHEN_STAFF', 'CASHIER'])).toBe(true);
  expect(relevant('REQUEST_WATER', ['SUPER_ADMIN'])).toBe(false);
  expect(relevant('UNKNOWN', ['MANAGER'])).toBe(false);
});
it('provides all configured alerts for managers and owners', () => {
  for (const kind of Object.keys(cues))
    for (const role of ['MANAGER', 'RESTAURANT_OWNER'])
      expect(relevant(kind, [role])).toBe(true);
});

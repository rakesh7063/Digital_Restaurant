import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { Board } from './Board';
import { elapsed, stageClock, advance, type Ticket } from './tickets';
afterEach(cleanup);
const row: Ticket = {
  id: 'ticket',
  orderId: 'order',
  tableName: 'Window 1',
  number: '123',
  createdAt: '2026-12-15T10:00:00Z',
  startedAt: '2026-12-15T10:05:00Z',
  readyAt: '2026-12-15T10:10:00Z',
  status: 'CONFIRMED',
  items: [{ name: 'Masala dosa', quantity: 2 }],
  notes: 'No onions',
};
const clock = Date.parse('2026-12-15T10:11:20Z');
it.each([
  ['CONFIRMED', '11:20'],
  ['PREPARING', '06:20'],
  ['READY', '01:20'],
] as const)('uses the server timestamp for %s', (status, expected) => {
  expect(elapsed(stageClock({ ...row, status }).since, clock)).toBe(expected);
});
it('labels older responses as ticket age and avoids negative elapsed values', () => {
  expect(stageClock({ ...row, status: 'PREPARING', startedAt: null })).toEqual({
    label: 'Ticket age',
    since: row.createdAt,
  });
  expect(elapsed(row.createdAt, 0)).toBe('00:00');
  expect(elapsed(row.createdAt, Date.parse(row.createdAt) + 3601000)).toBe(
    '60:01',
  );
});
it('keeps one valid action per stage and leaves served transitions to waiters', async () => {
  const onStep = vi.fn();
  const preparing = {
    ...row,
    id: 'other',
    status: 'PREPARING' as const,
    number: '124',
  };
  const ready = { ...row, id: 'last', status: 'READY' as const, number: '125' };
  render(
    <Board
      rows={[row, preparing, ready]}
      zone="Asia/Kolkata"
      pending={new Set()}
      blocked={false}
      onStep={onStep}
    />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByText('Start preparing'));
  await user.click(screen.getByText('Mark ready'));
  expect(onStep.mock.calls).toEqual([[row], [preparing]]);
  const card = within(screen.getByRole('article', { name: 'Order 125' }));
  expect(card.queryByRole('button')).toBeNull();
  expect(card.getByText(/No onions/)).toBeTruthy();
  expect(() => advance(ready)).toThrow('awaiting service');
});
it('prevents duplicate and offline actions', () => {
  const props = { rows: [row], zone: 'UTC', onStep: vi.fn() };
  const { rerender } = render(
    <Board {...props} pending={new Set(['ticket'])} blocked={false} />,
  );
  expect(screen.getByText('Updating…').hasAttribute('disabled')).toBe(true);
  rerender(<Board {...props} pending={new Set()} blocked />);
  expect(screen.getByText('Start preparing').hasAttribute('disabled')).toBe(
    true,
  );
});

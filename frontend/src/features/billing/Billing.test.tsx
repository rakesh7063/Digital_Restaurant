import { afterEach, it, expect, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { Payment } from './Payment';
import { Receipt } from './Receipt';
import { billSchema, eligible, type Bill } from './api';
import type { Order } from '../floor/api';
afterEach(cleanup);
const bill: Bill = {
  id: crypto.randomUUID(),
  sessionId: crypto.randomUUID(),
  number: 'B1',
  tableName: 'Garden',
  createdAt: '2026-12-15T12:00:00Z',
  paidAt: null,
  status: 'OPEN',
  total: '49.71',
  subtotal: '52.60',
  tax: '2.37',
  discount: '5.26',
  payment: null,
  items: [
    { name: 'Chai', unitPrice: '13.15', quantity: 4, lineTotal: '52.60' },
  ],
};
it('requires a served order and rejects mixed stages', () => {
  const served = { status: 'SERVED' } as Order;
  expect(eligible([])).toBe(false);
  expect(eligible([served])).toBe(true);
  expect(eligible([served, { ...served, status: 'READY' }])).toBe(false);
});
it('requires exact decimal strings', () => {
  expect(billSchema.safeParse(bill).success).toBe(true);
  expect(billSchema.safeParse({ ...bill, total: 49.71 }).success).toBe(false);
});
it('clears confirmation on method change and records the server total', async () => {
  const user = userEvent.setup();
  const act = vi.fn();
  render(<Payment act={act} bill={bill} blocked={false} allowReference />);
  await user.click(screen.getByRole('checkbox'));
  await user.click(screen.getByText('External UPI'));
  await user.click(screen.getByText('Confirm payment'));
  expect(act).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Reference (optional)'), 'UPI-123');
  await user.click(screen.getByRole('checkbox'));
  await user.click(screen.getByText('Confirm payment'));
  expect(act).toHaveBeenCalledWith('payments', {
    method: 'UPI',
    billId: bill.id,
    amount: '49.71',
    reference: 'UPI-123',
  });
});
it('blocks submissions during reconciliation', async () => {
  const act = vi.fn();
  render(<Payment act={act} bill={bill} blocked />);
  await userEvent.click(screen.getByText('Confirm payment'));
  expect(act).not.toHaveBeenCalled();
});
it('prints a paid receipt with no amount outstanding or payment controls', () => {
  const paid: Bill = {
    ...bill,
    status: 'PAID',
    paidAt: bill.createdAt,
    payment: { method: 'CASH' },
  };
  render(
    <>
      <Payment bill={paid} act={vi.fn()} blocked={false} />
      <Receipt bill={paid} restaurant="Birch" zone="Asia/Kolkata" />
    </>,
  );
  expect(screen.queryByRole('button')).toBeNull();
  const print = document.querySelector('.receipt-print')?.textContent;
  for (const label of [
    'Birch',
    'Chai',
    'B1',
    'Paid by CASH',
    '₹49.71',
    '₹2.37',
    '₹5.26',
    '₹0.00',
  ])
    expect(print).toContain(label);
});

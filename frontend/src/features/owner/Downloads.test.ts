import { dishPrice } from './api';
import { expect, test } from 'vitest';
import { dishRows } from './DishExport';
import { billDocument } from '../dining/billDocument';

const item = {
  paidAt: '2026-12-18T19:15:00Z',
  name: '=SUM(1,2)"<script>',
  quantity: 2,
  unitPrice: '12.50',
  lineTotal: '25.00',
};
const order = {
  number: '123',
  createdAt: '2026-12-17T19:00:00Z',
  items: [item],
};
test('exports local timestamps and protects spreadsheet cells', () => {
  const [row] = dishRows({
    zone: 'Asia/Kolkata',
    next: null,
    orders: [{ ...order, status: 'SERVED', tableName: 'Garden, 1' }],
  });
  expect(row).toContain('2026-12-18 00:30:00');
  expect(row).toContain('2026-12-19 00:45:00');
  expect(row).toContain('"Garden, 1"');
  expect(row).toContain(`"'=SUM(1,2)""<script>"`);
  expect(row).toContain('"2","12.50","25.00"');
});
test('open bills escape text and never expose session identifiers', () => {
  const html = billDocument(
    {
      ...order,
      id: 'uuid',
      sessionId: 'secret-session',
      payment: null,
      status: 'OPEN',
      total: '25.00',
    },
    'R&D',
    'Garden',
  );
  expect(html).toContain('Unpaid');
  expect(html).toContain('R&amp;D');
  expect(html).toContain('&lt;script&gt;');
  expect(html).not.toContain('secret-session');
});

test('never presents an average as the selling price', () => {
  const dish = {
    name: 'Pizza',
    quantity: 3,
    revenue: '750.00',
    unitPrice: '250.00',
  };
  expect(dishPrice({ ...dish, priceVaries: false })).toBe('₹250.00');
  expect(dishPrice({ ...dish, priceVaries: true })).toBe('—');
});

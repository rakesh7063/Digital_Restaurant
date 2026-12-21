import { useState } from 'react';
import { z } from 'zod';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui';
import { ApiError, staff } from '@/lib/api';
import { download } from '@/lib/download';

const str = z.string();
const page = z.object({
  zone: str,
  next: z.uuid().nullable(),
  orders: z.array(
    z.object({
      createdAt: str,
      number: str,
      tableName: str,
      status: str,
      items: z.array(
        z.object({
          paidAt: str.optional(),
          name: str,
          quantity: z.number(),
          unitPrice: str,
          lineTotal: str,
        }),
      ),
    }),
  ),
});

function cell(value: string) {
  const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function dishRows(data: z.infer<typeof page>) {
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    dateStyle: 'short',
    timeStyle: 'medium',
    timeZone: data.zone,
  });
  return data.orders.flatMap((o) =>
    o.items.map((i) =>
      [
        formatter.format(new Date(o.createdAt)),
        data.zone,
        o.number,
        o.tableName,
        o.status,
        i.name,
        String(i.quantity),
        i.unitPrice,
        i.lineTotal,
        i.paidAt ? formatter.format(new Date(i.paidAt)) : '',
      ]
        .map(cell)
        .join(','),
    ),
  );
}

export function DishExport({ from, to }: { from: string; to: string }) {
  const [paid, setPaid] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function save() {
    setBusy(true);
    setMessage('');
    try {
      const rows = [
        'Placed at,Time zone,Order,Table,Order status,Dish,Quantity,Unit price (INR),Line total (INR),Paid at',
      ];
      let after: string | null = null;
      do {
        const data: z.infer<typeof page> = await staff(
          'reports/dishes?local=1&from=' +
            from +
            '&to=' +
            to +
            (paid ? '&paid=1' : '') +
            (after ? '&after=' + after : ''),
          page,
        );
        if (paid && data.orders.some((o) => o.items.some((i) => !i.paidAt)))
          throw new ApiError(404);
        rows.push(...dishRows(data));
        after = data.next;
      } while (after);
      if (rows.length === 1) {
        setMessage(
          paid
            ? 'No dishes paid for on these dates.'
            : 'No orders placed on these dates.',
        );
        return;
      }
      download(
        (paid ? 'paid-dishes-' : 'dish-orders-') + from + '-' + to + '.csv',
        '\uFEFF' + rows.join('\r\n'),
        'text/csv;charset=utf-8',
      );
      setMessage(rows.length - 1 + ' dish lines exported.');
    } catch (error) {
      setMessage(
        error instanceof ApiError
          ? error.status === 404
            ? 'Dish export is unavailable. Update the restaurant API and refresh this page.'
            : error.message
          : 'Could not download the CSV. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="CSV date basis"
        className="min-h-11 rounded-xl border border-border bg-white px-3 text-sm font-medium"
        disabled={busy}
        value={paid ? 'paid' : 'placed'}
        onChange={(e) => {
          setPaid(e.target.value === 'paid');
          setMessage('');
        }}
      >
        <option value="paid">Paid dishes</option>
        <option value="placed">All orders placed</option>
      </select>
      <Button type="button" variant="outline" disabled={busy} onClick={save}>
        <Download size={17} />
        {busy ? 'Preparing CSV…' : 'Download dish CSV'}
      </Button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}

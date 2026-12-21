import { RestaurantBrand } from '@/components/RestaurantBrand';
import { createPortal } from 'react-dom';
import { inr } from '@/lib/money';
import { type Bill } from './api';
import './receipt.css';

export function Receipt({
  bill,
  restaurant,
  logoUrl,
  address,
  zone,
}: {
  bill: Bill;
  restaurant: string;
  logoUrl?: string;
  address?: string;
  zone: string;
}) {
  const paid = bill.status === 'PAID';
  const date = (iso: string) =>
    new Date(iso).toLocaleString('en-IN', { timeZone: zone });
  const content = (
    <div className="space-y-4 break-words">
      {import.meta.env.VITE_DEMO_RECEIPTS !== 'false' && (
        <p className="text-xs font-bold tracking-widest text-muted">
          DEMO RECEIPT
        </p>
      )}
      <RestaurantBrand address={address} logoUrl={logoUrl}>
        <h2 className="text-xl font-bold">{restaurant}</h2>
      </RestaurantBrand>
      <p className="text-sm">
        Bill #{bill.number} · {bill.tableName}
        <br />
        {date(bill.createdAt)}
      </p>
      <ul className="divide-y divide-border border-y border-border">
        {bill.items.map((item, i) => (
          <li key={i} className="flex justify-between gap-3 py-3">
            <span className="min-w-0 font-semibold">
              {item.name}
              <small className="block font-normal">
                {item.quantity} × {inr(item.unitPrice)}
              </small>
            </span>
            <span>{inr(item.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <dl className="space-y-2 tabular-nums">
        {[
          ['Subtotal', bill.subtotal],
          ['Discount', bill.discount],
          ['Tax', bill.tax],
          ['Total', bill.total],
          ['Amount due', paid ? '0.00' : bill.total],
        ].map(([label, value]) => (
          <div
            key={label}
            className="flex flex-wrap justify-between gap-1 last:text-xl last:font-bold"
          >
            <dt>{label}</dt>
            <dd>{value ? inr(value) : 'Not configured'}</dd>
          </div>
        ))}
      </dl>
      {paid && bill.payment && bill.paidAt && (
        <p className="border-t border-border pt-4 font-semibold">
          Paid by {bill.payment.method} · {inr(bill.total)}
          <br />
          {date(bill.paidAt)}
          {bill.payment.reference && (
            <span className="block">Reference {bill.payment.reference}</span>
          )}
        </p>
      )}
    </div>
  );
  return (
    <>
      {content}
      {paid &&
        createPortal(
          <div className="receipt-print">{content}</div>,
          document.body,
        )}
    </>
  );
}

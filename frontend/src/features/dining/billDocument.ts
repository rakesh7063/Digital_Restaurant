import type { Bill } from './api';

const escapeText = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

export function billDocument(
  bill: Bill,
  restaurant: string,
  table: string,
  address?: string,
  logoUrl?: string,
) {
  const rows = bill.items
    .map(
      (item) =>
        `<tr><td>${escapeText(item.name)}</td><td>${item.quantity}</td><td>${item.unitPrice}</td><td>${item.lineTotal}</td></tr>`,
    )
    .join('');
  const totals = [
    ['Subtotal', bill.subtotal],
    ['Discount', bill.discount],
    ['Tax', bill.tax],
    ['Total (INR)', bill.total],
  ]
    .map(([label, amount]) =>
      amount
        ? `<tr><th colspan="3">${label}</th><td>${label === 'Discount' && amount !== '0.00' ? '-' : ''}${amount}</td></tr>`
        : '',
    )
    .join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Bill #${escapeText(bill.number)}</title>
  <style>body{font:15px system-ui;color:#123348;max-width:36rem;margin:2rem auto;padding:0 12px;overflow-wrap:anywhere}
  table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
  td,th{padding:10px 3px;text-align:right;border-bottom:1px solid #ccdada}
  thead th:first-child,tbody td:first-child{text-align:left}tfoot tr:last-child{font-weight:bold;color:#09665f}</style>
  ${logoUrl && /^https:\/\//i.test(logoUrl) ? '<img referrerpolicy="no-referrer" width="72" height="72" style="object-fit:contain" alt="" src="' + escapeText(logoUrl).replaceAll('"', '&quot;') + '">' : ''}
  <h1>${escapeText(restaurant)}</h1>${address ? '<p style="white-space:pre-line">' + escapeText(address) + '</p>' : ''}<p>${escapeText(table)} · Bill #${escapeText(bill.number)}</p>
  ${bill.createdAt ? '<p>Issued ' + new Date(bill.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST</p>' : ''}
  <strong>${bill.status === 'PAID' ? 'Paid' + (bill.payment ? ' by ' + bill.payment.method : '') : 'Unpaid · Pay at the counter'}</strong>
  <table><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
  <tbody>${rows}</tbody><tfoot>${totals}</tfoot></table>
  ${bill.googleReviewUrl && /^https:\/\//.test(bill.googleReviewUrl) ? '<p><a rel="noreferrer" href="' + escapeText(bill.googleReviewUrl).replaceAll('"', '&quot;') + '">Review on Google</a></p>' : ''}</html>`;
}

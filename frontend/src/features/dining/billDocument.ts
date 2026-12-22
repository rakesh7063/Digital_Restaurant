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
  <style>@page{margin:10mm}
  body{font:11pt/1.4 system-ui;color:#183f37;max-width:145mm;margin:0 auto;overflow-wrap:anywhere}
  h1{font: bold 20pt Georgia,serif;margin:0 0 4pt}
  img{float:right;max-width:18%;height:auto}
  p{margin:5pt 0}
  tr,tfoot{break-inside:avoid}
  thead{display:table-header-group}
  tfoot{display:table-row-group}
  th:not(:first-child),td:not(:first-child){white-space:nowrap}
  table{clear:both;margin:12pt 0}
  a{color:inherit}
  @media(max-width:95mm){body{font-size:8pt}h1{font-size:13pt}td,th{padding:4px 1px!important}}
  table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
  td,th{padding:10px 3px;text-align:right;border-bottom:1px solid #ccdada}
  thead th:first-child,tbody td:first-child{text-align:left}tfoot tr:last-child{font-weight:bold;color:#09665f}</style>
  ${logoUrl && /^https:\/\//i.test(logoUrl) ? '<img referrerpolicy="no-referrer" width="72" height="72" style="object-fit:contain" alt="" src="' + escapeText(logoUrl).replaceAll('"', '&quot;') + '">' : ''}
  <h1>${escapeText(restaurant)}</h1>${address ? '<p style="white-space:pre-line">' + escapeText(address) + '</p>' : ''}<p>${escapeText(table)} · Bill #${escapeText(bill.number)}</p>
  ${bill.createdAt ? '<p>Issued ' + new Date(bill.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST</p>' : ''}
  <strong>${bill.status === 'PAID' ? 'Paid' + (bill.payment ? ' by ' + bill.payment.method : '') : 'Unpaid · Pay at the counter'}</strong>
  <table><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
  <tbody>${rows}</tbody><tfoot>${totals}</tfoot></table><p>Thank you for dining with us!</p>
</html>`;
}

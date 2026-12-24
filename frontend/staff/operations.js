import {
  state,
  api,
  el,
  box,
  strong,
  hint,
  title,
  stats,
  grid,
  line,
  actions,
  btn,
  badge,
  label,
  money,
  time,
  mutate,
  modal,
  field,
  confirmAction,
} from './ui.js';

const items = (rows) =>
  box(
    'summary',
    ...rows.map((i) =>
      line(
        strong(i.quantity + ' × ' + i.name),
        i.lineTotal ? money(i.lineTotal) : '',
      ),
    ),
  );
const post = (text, url) => btn(text, () => mutate(url), 'primary');
function ticket(row, buttons) {
  return box(
    'card',
    box('top', el('h3', '', row.tableName), badge(row.status)),
    hint('#' + row.number + ' · ' + time(row.createdAt)),
    items(row.items),
    row.total ? strong(money(row.total)) : null,
    actions(...buttons),
  );
}
function calls(rows) {
  if (!rows.length) return null;
  return box(
    'sheet',
    title('Service requests'),
    ...rows.map((r) =>
      line(
        box(
          '',
          strong(r.tableName + ' · ' + label(r.kind)),
          hint(time(r.createdAt)),
        ),
        post('Resolve', 'requests/' + r.id + '/resolve'),
      ),
    ),
  );
}
export async function floor() {
  const [first, orders, requests] = await Promise.all([
    api('first-orders'),
    api('orders'),
    api('requests'),
  ]);
  const cards = orders.map((row) => {
    const path = 'orders/' + row.id;
    const buttons =
      row.status === 'PENDING'
        ? [
            post('Confirm', path + '/confirm'),
            btn(
              'Decline',
              () =>
                confirmAction(
                  'Decline order',
                  'Decline #' + row.number + ' at ' + row.tableName + '?',
                  () => api(path + '/reject', 'POST'),
                ),
              'danger',
            ),
          ]
        : row.status === 'READY'
          ? [post('Mark served', path + '/serve')]
          : [];
    return ticket(row, buttons);
  });
  return [
    stats({
      'To confirm': orders.filter((o) => o.status === 'PENDING').length,
      'In kitchen': orders.filter((o) =>
        ['PREPARING', 'CONFIRMED'].includes(o.status),
      ).length,
      Ready: orders.filter((o) => o.status === 'READY').length,
      Requests: requests.length,
    }),
    calls(requests),
    title('First Order Requests'),
    grid(
      first.pending.map((r) =>
        box(
          'card',
          strong(r.table.name + ' · #' + r.reference),
          hint(time(r.submittedAt)),
          r.joining ? strong('Join visit') : items(r.items),
          strong(money(r.total)),
          hint('Verify guest and reference at the table before accepting.'),
          actions(
            btn(
              r.joining ? 'Approve device' : 'Accept Order',
              () => {
                if (
                  window.confirm(
                    'Guest present with reference ' + r.reference + '?',
                  )
                )
                  return mutate('first-orders/' + r.id + '/approve', 'POST', {
                    present: true,
                  });
              },
              'primary',
            ),
            post('Reject', 'first-orders/' + r.id + '/reject'),
          ),
        ),
      ),
      'No pending requests.',
    ),
    title('Open orders'),
    grid(cards, 'No open orders. New orders will appear here.'),
  ];
}
export async function kitchen() {
  const rows = await api('kitchen/tickets');
  return [
    stats({
      Waiting: rows.filter((r) => r.status === 'CONFIRMED').length,
      Preparing: rows.filter((r) => r.status === 'PREPARING').length,
      Ready: rows.filter((r) => r.status === 'READY').length,
    }),
    grid(
      rows.map((r) => {
        const path = 'kitchen/tickets/' + r.id;
        return ticket(
          r,
          r.status === 'CONFIRMED'
            ? [post('Start cooking', path + '/start')]
            : r.status === 'PREPARING'
              ? [post('Mark ready', path + '/ready')]
              : [hint('Waiting for pickup')],
        );
      }),
      'The kitchen queue is clear.',
    ),
  ];
}
function receipt(b) {
  modal('Bill #' + b.number, [
    hint(
      state.restaurant.name + ' · ' + b.tableName + ' · ' + time(b.createdAt),
    ),
    items(b.items),
    line(strong('Total'), strong(money(b.total))),
    hint(b.payment ? 'Paid by ' + b.payment.method : 'Payment outstanding'),
    btn('Print', () => window.print()),
  ]);
}
function collect(b) {
  modal(
    'Record payment',
    [
      hint(b.tableName + ' · #' + b.number),
      items(b.items),
      line(strong('Amount due'), strong(money(b.total))),
      field('method', 'Payment received by', ['CASH', 'UPI', 'CARD']),
      hint(
        'Record only after receiving the full amount. This does not charge a card.',
      ),
    ],
    'Confirm ' + money(b.total) + ' received',
    (data) =>
      api('payments', 'POST', {
        billId: b.id,
        amount: b.total,
        method: data.method,
      }),
  );
}
let paymentPage = 1;
export async function counter() {
  const [orders, bills, payments, requests] = await Promise.all([
    api('orders'),
    api('bills'),
    api('payments?page=' + paymentPage),
    api('requests'),
  ]);
  const groups = new Map();
  for (const row of orders) {
    if (!groups.has(row.sessionId)) groups.set(row.sessionId, []);
    groups.get(row.sessionId).push(row);
  }
  const due = [];
  for (const [sessionId, rows] of groups) {
    if (bills.some((b) => b.sessionId === sessionId)) continue;
    const ready = rows.every((r) => r.status === 'SERVED');
    due.push(
      box(
        'card',
        box(
          'top',
          title(rows[0].tableName),
          badge(ready ? 'SERVED' : 'PREPARING'),
        ),
        ...rows.map((o) => line('#' + o.number, money(o.total))),
        ready
          ? btn(
              'Issue bill',
              () =>
                confirmAction(
                  'Issue bill',
                  'This closes ordering for ' +
                    rows[0].tableName +
                    '. Include all served orders?',
                  () => api('bills', 'POST', { sessionId }),
                ),
              'primary',
            )
          : hint('Waiting for all orders to be served.'),
      ),
    );
  }
  return [
    calls(requests.filter((r) => r.kind === 'BILL')),
    title('Unpaid bills'),
    grid(
      bills.map((b) =>
        box(
          'card',
          box('top', title(b.tableName), badge('OPEN')),
          hint('#' + b.number),
          items(b.items),
          strong(money(b.total)),
          actions(
            btn('Record payment', () => collect(b), 'primary'),
            btn('View bill', () => receipt(b)),
          ),
        ),
      ),
      'No bills awaiting payment.',
    ),
    title('Table checks'),
    grid(due, 'No tables waiting for a bill.'),
    box(
      'sheet',
      title('Payment history'),
      ...payments.items.map((p) =>
        line(
          box(
            '',
            strong(p.bill.tableName + ' · ' + money(p.amount)),
            hint(time(p.createdAt) + ' · ' + p.method),
          ),
          btn('Receipt', async () => receipt(await api('bills/' + p.billId))),
        ),
      ),
      actions(
        paymentPage > 1
          ? btn('Previous', () => {
              paymentPage--;
              return state.render();
            })
          : null,
        payments.hasMore
          ? btn('Next', () => {
              paymentPage++;
              return state.render();
            })
          : null,
      ),
    ),
  ];
}
let range;
export async function reports() {
  const zone = state.restaurant?.timeZone || 'Asia/Kolkata';
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(
    new Date(),
  );
  range ??= { from: today, to: today };
  const [data, audit] = await Promise.all([
    api('reports/sales?local=1&' + new URLSearchParams(range)),
    api('reports/audit'),
  ]);
  return [
    box(
      'bar',
      hint(range.from + ' – ' + range.to + ' · ' + zone),
      btn('Change dates', () =>
        modal(
          'Reporting period',
          [
            field('from', 'From', 'date', range.from),
            field('to', 'Through', 'date', range.to),
          ],
          'Apply',
          (values) => {
            if (
              values.from > values.to ||
              Date.parse(values.to) - Date.parse(values.from) > 365 * 86400000
            )
              throw Error('Choose a period of 1 to 366 days.');
            range = values;
          },
        ),
      ),
    ),
    stats({
      Revenue: money(data.revenue),
      'Paid bills': data.paidBills,
      'Outstanding now': money(data.outstanding),
      'Open bills now': data.openBills,
    }),
    box(
      'grid',
      box(
        'sheet',
        title('Payment methods'),
        ...data.methods.map((m) =>
          line(label(m.method) + ' · ' + m.count, money(m.amount)),
        ),
      ),
      box(
        'sheet',
        title('Orders'),
        ...data.orders.map((o) => line(label(o.status), String(o.count))),
      ),
    ),
    box(
      'sheet',
      title('Top dishes'),
      ...data.top.map((i) =>
        line(i.quantity + ' × ' + i.name, money(i.revenue)),
      ),
    ),
    box(
      'sheet',
      title('Latest activity'),
      ...audit.map((r) =>
        line(
          box('', strong(label(r.action)), hint(r.actor?.email || 'Diner')),
          hint(time(r.createdAt)),
        ),
      ),
    ),
  ];
}

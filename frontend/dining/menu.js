'use strict';
const $ = (selector) => document.querySelector(selector);
const code = location.hash.slice(1);
const storageKey = 'dining:' + code;
const money = (value) => '₹' + value;
let token,
  menu,
  session,
  cart,
  filter = '',
  busy = false,
  timer;
const dialog = $('dialog');
const action = $('#action');
function element(tag, text, style) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (style) node.className = style;
  return node;
}
function button(text, fn, style) {
  const node = element('button', text, style);
  node.onclick = fn;
  return node;
}
let draft;
async function request(route, method = 'GET', body) {
  if (draft && route.startsWith('cart')) route = 'drafts/' + route;
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token && !body?.code) headers.Authorization = 'Bearer ' + token;
  const response = await fetch('/api/v1/dining/' + route, {
    method,
    headers,
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  if (!response.ok) throw response.status;
  return response.json();
}
let orders = [],
  bills = [],
  pending = [],
  socket;
function forget() {
  draft = null;
  sessionStorage.removeItem(storageKey + ':draft');
  socket?.disconnect();
  socket = null;
  orders = [];
  bills = [];
  pending = [];
  token = session = cart = null;
  clearTimeout(timer);
  sessionStorage.removeItem(storageKey);
  dialog.close();
}
function notify(message) {
  dialog.close();
  $('#alert').textContent = message;
  $('#alert').hidden = false;
  clearTimeout(notify.timeout);
  notify.timeout = setTimeout(() => ($('#alert').hidden = true), 5000);
}
function draw() {
  $('main').hidden = false;
  $('#restaurant').textContent = menu.restaurantName;
  document.title = menu.restaurantName + ' · Menu';
  $('#table').textContent = menu.tableName;
  $('#status').textContent = session
    ? 'Checked in until ' +
      new Date(session.expiresAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : menu.available
      ? 'Browse the menu, then start dining to add dishes.'
      : 'Browse only · This table is occupied.';
  renderVisit();
  $('footer').hidden = !!bills.length;
  action.textContent = session
    ? 'View cart · ' +
      cart.count +
      ' ' +
      (cart.count === 1 ? 'item' : 'items') +
      ' · ' +
      money(cart.subtotal)
    : menu.available
      ? 'Start dining'
      : 'Request to join';
  action.setAttribute('aria-label', action.textContent);
  const nav = $('nav');
  const left = nav.scrollLeft;
  nav.replaceChildren();
  if (!menu.categories.some((c) => c.id === filter)) filter = '';
  for (const category of [{ name: 'All', id: '' }, ...menu.categories]) {
    const chip = button(category.name, () => {
      filter = category.id;
      for (const child of nav.children)
        child.setAttribute('aria-pressed', String(child === chip));
      renderItems();
      window.scrollTo(0, Math.min(window.scrollY, $('main').offsetTop));
    });
    chip.setAttribute('aria-pressed', String(filter === category.id));
    nav.append(chip);
  }
  nav.scrollLeft = left;
  renderItems();
  if (session) renderCart();
}
function controls(id, name, q) {
  const modify = (next) =>
    run(async () => {
      const path = 'cart/items/' + id;
      cart = next
        ? await request(path, 'PUT', { quantity: next })
        : await request(path, 'DELETE');
      draw();
    });
  if (!q) {
    const add = button('Add +', () => modify(1), 'add');
    add.setAttribute('aria-label', 'Add ' + name);
    return add;
  }
  const group = element('div', undefined, 'step');
  const minus = button('−', () => modify(q - 1));
  const plus = button('+', () => modify(q + 1));
  minus.setAttribute('aria-label', 'Decrease ' + name);
  plus.setAttribute('aria-label', 'Increase ' + name);
  plus.disabled = q >= 99;
  group.append(minus, element('span', q), plus);
  return group;
}
function renderItems() {
  const root = $('#catalog');
  root.replaceChildren();
  const query = $('input').value.trim().toLowerCase();
  const counts = new Map(
    cart?.items.map((line) => [line.menuItemId, line.quantity]),
  );
  for (const category of menu.categories) {
    if (filter && category.id !== filter) continue;
    const items = category.items.filter((item) =>
      (item.name + ' ' + item.description).toLowerCase().includes(query),
    );
    if (!items.length) continue;
    const heading = element('div', undefined, 'section');
    heading.append(element('h2', category.name), element('span', items.length));
    root.append(heading);
    for (const item of items) {
      const row = element('article', undefined, 'row');
      const text = element('div');
      text.append(element('h3', item.name));
      if (item.description) text.append(element('p', item.description));
      text.append(element('span', money(item.price), 'price'));
      row.append(text);
      if (!item.available) row.append(element('span', 'Sold out', 'sold'));
      else if (session && !bills.length)
        row.append(controls(item.id, item.name, counts.get(item.id) || 0));
      root.append(row);
    }
  }
  if (!root.children.length)
    root.append(
      element(
        'p',
        query
          ? 'No dishes found. Try a different search.'
          : 'No dishes on the menu yet.',
      ),
    );
}
function renderCart() {
  const lines = $('#lines');
  lines.replaceChildren();
  for (const line of cart.items) {
    const row = element('article', undefined, 'row');
    const text = element('div');
    text.append(
      element('h3', line.name),
      element('p', line.quantity + ' × ' + money(line.unitPrice)),
    );
    text.append(
      element(
        'span',
        line.available ? money(line.lineTotal) : 'Sold out · excluded',
        line.available ? 'price' : 'sold',
      ),
    );
    row.append(
      text,
      line.available
        ? controls(line.menuItemId, line.name, line.quantity)
        : button('Remove', () =>
            run(async () => {
              cart = await request('cart/items/' + line.menuItemId, 'DELETE');
              draw();
            }),
          ),
    );
    lines.append(row);
  }
  if (!cart.count)
    lines.append(element('p', 'Your cart is empty. Add a dish from the menu.'));
  $('#clear').hidden = !cart.count;
  $('#place').disabled =
    !cart.count || cart.items.some((i) => !i.available) || !!bills.length;
  $('#subtotal').textContent = money(cart.subtotal);
  $('#note').textContent =
    'Review the quantities and current prices before placing this order.';
}
async function refresh() {
  menu = await request('menu', 'POST', { code });
  if (draft) {
    const state = await request('drafts');
    if (state.status === 'DRAFT') {
      session = draft;
      cart = state.basket;
      draw();
      $('#visit').hidden = true;
      return;
    }
    if (state.status === 'PENDING') {
      $('main').hidden = $('footer').hidden = $('#visit').hidden = true;
      $('#status').textContent =
        (state.joining
          ? 'Join request sent. '
          : 'Order request sent. Our staff will confirm your order shortly. ') +
        'Reference ' +
        state.reference;
      return;
    }
    $('main').hidden = false;
    if (state.status !== 'APPROVED') {
      forget();
      draw();
      notify(state.reason || 'Request expired. Please try again.');
      return;
    }
    token = draft.accessKey;
    const verified = await request('access');
    sessionStorage.setItem(storageKey + ':proof', verified.feedbackToken);
    sessionStorage.setItem(storageKey, token);
    draft = null;
    sessionStorage.removeItem(storageKey + ':draft');
  }
  if (token) {
    session = await request('session');
    cart = await request('cart');
    await syncVisit();
    if (!socket && window.io) {
      socket = window.io('/updates', { auth: { diningToken: token } });
      socket.on('changed', updateVisit);
      socket.on('disconnect', (reason) => {
        if (reason === 'io server disconnect') updateVisit();
      });
    }
    clearTimeout(timer);
    timer = setTimeout(
      () => run(refresh),
      Math.max(1000, Date.parse(session.expiresAt) - Date.now() + 500),
    );
  }
  draw();
}
async function run(task) {
  if (busy) return;
  busy = true;
  try {
    await task();
  } catch (status) {
    if (status === 401 || status === 409) {
      if (status === 401) {
        const proof = sessionStorage.getItem(storageKey + ':proof');
        forget();
        if (proof) {
          try {
            const res = await fetch('/api/v1/feedback/receipt', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: proof }),
              cache: 'no-store',
            });
            if (res.ok) {
              const { bill } = await res.json();
              dialog.close();
              $('main').hidden = $('footer').hidden = true;
              $('#status').textContent =
                'Payment successful · Paid by ' +
                bill.payment.method +
                ' · ' +
                money(bill.total);
              return;
            }
          } catch {
            notify('Check your connection and reload.');
            return;
          }
        }
      }
      try {
        await refresh();
      } catch {
        unavailable();
      }
      notify(
        status === 401
          ? 'Your session has ended.'
          : 'Details changed. Review the latest menu and cart.',
      );
    } else if (status === 404 && session) {
      try {
        await refresh();
        notify('The menu changed. Please review your cart.');
      } catch {
        unavailable();
      }
    } else if (!menu || status === 404 || status === 400) unavailable();
    else notify('Could not update. Please reload and try again.');
  } finally {
    busy = false;
  }
}
function unavailable() {
  socket?.disconnect();
  socket = null;
  dialog.close();
  $('main').hidden = $('footer').hidden = true;
  $('#restaurant').textContent = 'Menu unavailable';
  $('#status').textContent = 'Please rescan the table code or ask a waiter.';
}
action.onclick = () =>
  run(async () => {
    if (session) {
      await refresh();
      if (!bills.length) dialog.showModal();
    } else {
      const browser = localStorage.getItem('dining-browser') || uuid();
      localStorage.setItem('dining-browser', browser);
      session = draft = await request('drafts', 'POST', {
        code,
        browser,
        joining: !menu.available,
      });
      token = draft.token;
      sessionStorage.setItem(storageKey + ':draft', JSON.stringify(draft));
      await refresh();
    }
  });
$('input').oninput = renderItems;
$('#close').onclick = $('#back').onclick = () => dialog.close();
$('#clear').onclick = () =>
  run(async () => {
    cart = await request('cart', 'DELETE');
    draw();
  });
window.addEventListener('hashchange', () => location.reload());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && menu) run(refresh);
});
run(async () => {
  if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw 400;
  draft = JSON.parse(sessionStorage.getItem(storageKey + ':draft') || 'null');
  token = draft?.token || sessionStorage.getItem(storageKey);
  await refresh();
});

function renderVisit() {
  $('#visit').hidden = !session || !!draft;
  if (!session || draft) return;
  const tracking = $('#tracking');
  tracking.replaceChildren();
  const labels = {
    PENDING: 'Awaiting confirmation',
    CONFIRMED: 'Confirmed',
    PREPARING: 'In the kitchen',
    READY: 'Ready to serve',
    SERVED: 'Served',
    REJECTED: 'Declined · Please ask a waiter',
  };
  for (const order of orders) {
    const line = element('div', undefined, 'visit-line');
    line.append(
      element('strong', '#' + order.number + ' · ' + labels[order.status]),
      element(
        'p',
        order.items.map((i) => i.quantity + ' × ' + i.name).join(', ') +
          ' · ' +
          money(order.total),
      ),
    );
    tracking.append(line);
  }
  const receipt = bills[0];
  if (receipt) {
    const row = element('div', undefined, 'visit-line');
    row.append(
      element(
        'strong',
        'Bill #' +
          receipt.number +
          ' · ' +
          (receipt.paidAt
            ? 'Paid by ' + receipt.payment.method
            : 'Pay at the counter'),
      ),
    );
    for (const i of receipt.items)
      row.append(
        element('p', i.quantity + ' × ' + i.name + ' · ' + money(i.lineTotal)),
      );
    row.append(element('strong', 'Total ' + money(receipt.total)));
    tracking.append(row);
  }
  for (const [id, kind] of [
    ['help', 'WAITER'],
    ['water', 'WATER'],
    ['bill', 'BILL'],
  ]) {
    const btn = $('#' + id);
    btn.hidden = !!receipt && (kind === 'BILL' || !!receipt.paidAt);
    const waiting = pending.some((p) => p.kind === kind);
    btn.disabled = waiting;
    btn.textContent =
      { WAITER: 'Call waiter', WATER: 'Water please', BILL: 'Request bill' }[
        kind
      ] + (waiting ? ' ✓' : '');
    btn.onclick = () =>
      run(async () => {
        await request('requests', 'POST', { kind });
        await syncVisit();
        renderVisit();
        notify('Request sent to staff');
      });
  }
}
async function syncVisit() {
  [orders, bills, pending] = await Promise.all(
    ['orders', 'bills', 'requests'].map((route) => request(route)),
  );
}
function updateVisit() {
  if (draft) {
    if (!document.hidden) run(refresh);
    return;
  }
  if (!session || busy || document.hidden) return;
  run(async () => {
    const prior = JSON.stringify([orders, bills, pending]);
    await syncVisit();
    if (prior !== JSON.stringify([orders, bills, pending])) {
      if (bills.length) {
        dialog.close();
        draw();
      } else renderVisit();
    }
  });
}
function uuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(
    bytes,
    (b, i) =>
      ([4, 6, 8, 10].includes(i) ? '-' : '') + b.toString(16).padStart(2, '0'),
  ).join('');
}
$('#place').onclick = () =>
  run(async () => {
    const key = 'attempt:' + session.sessionId + ':' + cart.quote;
    const requestId = sessionStorage.getItem(key) || uuid();
    sessionStorage.setItem(key, requestId);
    const order = await request(draft ? 'drafts/submit' : 'orders', 'POST', {
      requestId,
      quote: cart.quote,
    });
    sessionStorage.removeItem(key);
    dialog.close();
    await refresh();
    window.scrollTo(0, 0);
    if (order.number) notify('Order #' + order.number + ' sent');
  });
setInterval(() => {
  if (draft) updateVisit();
}, 2500);
setInterval(updateVisit, 10000);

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
async function request(route, method = 'GET', body) {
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
function forget() {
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
  $('footer').hidden = !session && !menu.available;
  action.textContent = session
    ? 'View cart · ' +
      cart.count +
      ' ' +
      (cart.count === 1 ? 'item' : 'items') +
      ' · ' +
      money(cart.subtotal)
    : 'Start dining';
  action.setAttribute('aria-label',action.textContent);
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
      else if (session)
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
  $('#subtotal').textContent = money(cart.subtotal);
  $('#note').textContent = 'Current menu prices. No order has been placed.';
}
async function refresh() {
  menu = await request('menu', 'POST', { code });
  if (token) {
    session = await request('session');
    cart = await request('cart');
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
      if (status === 401) forget();
      try {
        await refresh();
      } catch {
        unavailable();
      }
      notify(
        status === 401
          ? 'Your session has ended.'
          : 'Availability changed. Please check the menu.',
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
  dialog.close();
  $('main').hidden = $('footer').hidden = true;
  $('#restaurant').textContent = 'Menu unavailable';
  $('#status').textContent = 'Please rescan the table code or ask a waiter.';
}
action.onclick = () =>
  run(async () => {
    if (session) {
      await refresh();
      dialog.showModal();
    } else {
      session = await request('sessions', 'POST', { code });
      token = session.token;
      sessionStorage.setItem(storageKey, token);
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
  token = sessionStorage.getItem(storageKey);
  await refresh();
});

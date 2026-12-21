export const $ = (s) => document.querySelector(s);
export const state = {};
const key = sessionStorage.getItem('platform-session') ? 'platform-session' : 'staff-session';
export function store(pair) {
  state.pair = pair;
  if (pair) sessionStorage.setItem(key, JSON.stringify(pair));
  else sessionStorage.removeItem(key);
}
state.pair = JSON.parse(sessionStorage.getItem(key) || 'null');
export const has = (...roles) => roles.some((r) => state.me.roles.includes(r));
export const money = (n) => '₹' + n;
export const time = (s) =>
  new Date(s).toLocaleString('en-IN', {
    timeZone: state.restaurant?.timeZone || 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    day: 'numeric',
    month: 'short',
  });
export const label = (s) =>
  s === 'UPI'
    ? 'UPI'
    : s
        .replaceAll('_', ' ')
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase());
let refreshing;
export async function api(path, method = 'GET', body, retry = true) {
  const pair = state.pair;
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (
    pair &&
    !path.startsWith('auth/login') &&
    !path.startsWith('auth/refresh')
  )
    headers.Authorization = 'Bearer ' + pair.accessToken;
  const response = await fetch('/api/v1/' + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (response.status === 401 && pair && retry) {
    if (pair === state.pair) {
      refreshing ??= api(
        'auth/refresh',
        'POST',
        { refreshToken: pair.refreshToken },
        false,
      )
        .then((tokens) => {
          if (pair === state.pair) {
            store(tokens);
            state.connect();
          }
        })
        .catch((error) => {
          if (error.status === 401) {
            store(null);
            location.reload();
          }
          throw error;
        })
        .finally(() => {
          refreshing = null;
        });
      await refreshing;
    }
    return api(path, method, body, false);
  }
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) {
    const message =
      response.status === 400
        ? 'Check the required fields and values.'
        : response.status === 429
          ? 'Too many attempts. Please wait a minute.'
          : data.message;
    throw Object.assign(new Error(message), { status: response.status });
  }
  return data;
}
export async function all(path) {
  const rows = [];
  for (let page = 1; ; page++) {
    const chunk = await api(path + '?limit=100&page=' + page);
    rows.push(...chunk.items);
    if (!chunk.hasMore) return rows;
  }
}
export function el(tag, cls, ...children) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(
    ...children.filter((child) => child !== undefined && child !== null),
  );
  return node;
}
export const box = (cls, ...kids) => el('div', cls, ...kids);
export const title = (text) => el('h2', '', text);
export const strong = (text) => el('strong', '', text);
export const hint = (text) => el('p', '', text);
export const badge = (text) => el('span', 'badge ' + text, label(text));
export const actions = (...kids) => box('actions', ...kids);
export const grid = (items, empty) =>
  items.length ? box('grid', ...items) : box('empty', empty);
export const stats = (items) =>
  box(
    'stats',
    ...Object.entries(items).map(([k, v]) =>
      box('stat', el('small', '', k), strong(String(v))),
    ),
  );
export const line = (left, right) => box('line', left, right);
export function toast(text) {
  $('#toast').textContent = text;
  $('#toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($('#toast').hidden = true), 4200);
}
export function btn(name, fn, cls = '') {
  const button = el('button', cls, name);
  button.type = 'button';
  button.onclick = async () => {
    button.disabled = true;
    try {
      await fn();
    } catch (e) {
      if ($('dialog').open) $('#formError').textContent = e.message;
      else toast(e.message);
    } finally {
      button.disabled = false;
    }
  };
  return button;
}
export function field(key, name, type = 'text', value = '', attrs = {}) {
  const input = el(
    Array.isArray(type) ? 'select' : type === 'textarea' ? 'textarea' : 'input',
  );
  if (Array.isArray(type))
    for (const option of type) {
      const [v, text] = Array.isArray(option)
        ? option
        : [option, label(option)];
      input.add(new Option(text, v));
    }
  else if (type !== 'textarea') input.type = type;
  input.name = key;
  input.required = true;
  if (value !== '') input.value = value;
  Object.assign(input, attrs);
  return el('label', '', name, input);
}
export function modal(name, fields, submit, save) {
  const dialog = $('dialog');
  $('#editor h2').textContent = name;
  $('#fields').replaceChildren(...fields);
  $('#submit').hidden = !submit;
  $('#submit').textContent = submit || '';
  $('#formError').textContent = '';
  $('#editor').onsubmit = async (e) => {
    e.preventDefault();
    if (!save || $('#submit').disabled) return;
    $('#submit').disabled = true;
    try {
      await save(Object.fromEntries(new FormData(e.target)));
      dialog.close();
      await state.render();
    } catch (error) {
      $('#formError').textContent = error.message;
    } finally {
      $('#submit').disabled = false;
    }
  };
  dialog.showModal();
}
export function confirmAction(name, text, fn) {
  modal(name, [hint(text)], name, fn);
}
export async function mutate(path, method = 'POST', body = {}) {
  await api(path, method, body);
  await state.render();
}

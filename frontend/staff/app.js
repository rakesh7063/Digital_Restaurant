import { $, state, store, api, has, label, toast, btn, box } from './ui.js';
import { floor, kitchen, counter, reports } from './operations.js';
import { tables, menu, team, settings, platform } from './manage.js';

const paths = {
  Floor: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  Kitchen: 'M3 17a9 9 0 0 1 18 0H3ZM2 20h20M12 8V4m-2 0h4',
  Counter: 'M5 3h14v18l-3-2-4 2-4-2-3 2ZM9 8h6M9 12h6M9 16h3',
  Tables: 'M3 7h18v4H3zM6 11v9m12-9v9',
  Menu: 'M4 4h16v16H4zM8 8h8m-8 4h8m-8 4h4',
  Team: 'M3 21v-2a6 6 0 0 1 12 0v2M9 11a4 4 0 1 0 0-8 4 4 0 1 0 0 8M17 5q5 4 0 7m0 2q5 1 4 7',
  Reports: 'M4 4v16h17M9 16V9m5 7V4m5 12v-5',
  Settings: 'M3 7h6m4 0h8M3 17h10m4 0h4M9 4h4v6H9zM13 14h4v6h-4z',
  Platform: 'M3 21h18M6 21V3h12v18M9 7h6m-6 5h6m-6 5h6',
};
const views = {
  Floor: floor,
  Kitchen: kitchen,
  Counter: counter,
  Tables: tables,
  Menu: menu,
  Team: team,
  Reports: reports,
  Settings: settings,
  Platform: platform,
};
let socket,
  sequence = 0,
  active,
  last = '';
function online(value) {
  $('#live').textContent = value ? 'Live' : 'Polling';
  $('#live').classList.toggle('online', value);
}
state.connect = () => {
  socket?.disconnect();
  online(false);
  if (!window.io) return;
  socket = window.io('/updates', {
    auth: { staffToken: state.pair.accessToken },
  });
  socket.on('connect', () => online(true));
  socket.on('disconnect', () => online(false));
  socket.on('changed', () => {
    if (!document.hidden && !$('dialog').open) state.render(true);
  });
};
state.render = async (quiet = false) => {
  const id = ++sequence;
  const name = active;
  if (!quiet) $('#content').replaceChildren(box('empty', 'Loading…'));
  try {
    const children = await views[name]();
    if (id !== sequence) return;
    const holder = box('', ...children);
    const signature = holder.innerHTML;
    if (!quiet || last !== signature) {
      $('#content').replaceChildren(...holder.childNodes);
      last = signature;
    }
  } catch (e) {
    if (id === sequence) {
      if (!quiet) $('#content').replaceChildren(box('empty', e.message));
      else toast(e.message);
    }
  }
};
function navigate(name) {
  active = name;
  location.hash = name;
  $('header h1').textContent =
    {
      Floor: 'Dining room',
      Kitchen: 'Kitchen display',
      Counter: 'Bills & payments',
      Platform: 'Restaurants',
    }[name] || name;
  for (const b of $('nav').children)
    b.setAttribute('aria-current', b.textContent === name ? 'page' : 'false');
  state.render();
  window.scrollTo(0, 0);
}
async function boot() {
  state.me = await api('auth/me');
  state.restaurant = await api('restaurant');
  const manager = has('RESTAURANT_OWNER', 'MANAGER');
  const allowed = {
    Floor: manager || has('WAITER'),
    Kitchen: manager || has('KITCHEN_STAFF'),
    Counter: manager || has('CASHIER'),
    Tables: manager || has('WAITER'),
    Menu: manager,
    Team: manager,
    Reports: manager,
    Settings: manager,
    Platform: has('SUPER_ADMIN'),
  };
  const links = Object.keys(views).filter((name) => allowed[name]);
  if (!links.length) throw Error('No workspace assigned to this role.');
  $('#restaurant').textContent = state.restaurant.name;
  $('#account').textContent =
    state.me.email + ' · ' + state.me.roles.map(label).join(', ');
  $('#date').textContent = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: state.restaurant.timeZone,
  });
  $('nav').replaceChildren(
    ...links.map((name) => {
      const b = btn(name, () => navigate(name));
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      const p = document.createElementNS(svg.namespaceURI, 'path');
      p.setAttribute('d', paths[name]);
      svg.append(p);
      b.prepend(svg);
      return b;
    }),
  );
  $('#login').hidden = true;
  $('#workspace').hidden = false;
  state.connect();
  const choose = () =>
    navigate(
      links.includes(location.hash.slice(1))
        ? location.hash.slice(1)
        : links[0],
    );
  window.onhashchange = () => {
    if (active !== location.hash.slice(1)) choose();
  };
  choose();
}
$('#signin').onsubmit = async (e) => {
  e.preventDefault();
  const button = $('#signin button');
  button.disabled = true;
  $('#loginError').textContent = '';
  try {
    store(
      await api(
        'auth/login',
        'POST',
        Object.fromEntries(new FormData(e.target)),
        false,
      ),
    );
    e.target.reset();
    await boot();
  } catch (error) {
    $('#loginError').textContent = error.message;
    store(null);
  } finally {
    button.disabled = false;
  }
};
$('#logout').onclick = async () => {
  try {
    await api('auth/logout', 'POST', {});
  } finally {
    store(null);
    socket?.disconnect();
    location.replace('/staff');
  }
};
$('#reload').onclick = () => state.render();
$('#close').onclick = () => $('dialog').close();
setInterval(() => {
  if (
    active &&
    !document.hidden &&
    !$('dialog').open &&
    ['Floor', 'Kitchen', 'Counter', 'Tables'].includes(active)
  )
    state.render(true);
}, 10000);
if (state.pair)
  boot().catch((e) => {
    $('#loginError').textContent = e.message;
    store(null);
  });

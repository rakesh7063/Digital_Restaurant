import {
  $,
  state,
  api,
  all,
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
  has,
} from './ui.js';

const text = (key, name, value = '', maxLength = 100) =>
  field(key, name, 'text', value, { maxLength });
const email = () =>
  field('email', 'Email address', 'email', '', { maxLength: 254 });
const mobile = (value = '') =>
  field('mobile', 'Mobile number', 'tel', value, {
    pattern: '([+]91)?[6-9][0-9]{9}',
  });
const destroy = (path, name) =>
  btn(
    'Delete',
    () =>
      confirmAction('Delete', 'Delete ' + name + '?', () =>
        api(path, 'DELETE'),
      ),
    'danger',
  );
function editTable(row) {
  modal(
    row ? 'Edit table' : 'New table',
    [
      text('name', 'Table name', row?.name, 80),
      field('capacity', 'Seats', 'number', row?.capacity || 4, {
        min: 1,
        max: 100,
      }),
      ...(row
        ? [
            field(
              'enabled',
              'Access',
              [
                ['yes', 'Enabled'],
                ['no', 'Disabled'],
              ],
              row.enabled ? 'yes' : 'no',
            ),
            hint('Disabling ends the current dining session.'),
          ]
        : []),
    ],
    'Save table',
    (data) =>
      api(row ? 'tables/' + row.id : 'tables', row ? 'PATCH' : 'POST', {
        name: data.name,
        capacity: Number(data.capacity),
        ...(row ? { enabled: data.enabled === 'yes' } : {}),
      }),
  );
}
async function qr(row) {
  const result = await api('tables/' + row.id + '/qr');
  const image = el('img');
  image.src = result.image;
  image.alt = row.name + ' QR code';
  const open = el('a', 'button', 'Open menu');
  open.href = result.url;
  open.target = '_blank';
  open.rel = 'noopener noreferrer';
  const download = el('a', 'button', 'Download PNG');
  download.href = result.image;
  download.download = 'table-' + row.id + '.png';
  modal(row.name, [
    image,
    actions(open, download),
    hint('Changing the QR ends this session and invalidates the old printout.'),
    btn(
      'Replace QR',
      () =>
        confirmAction('Replace QR', 'You will need to print a new code.', () =>
          api('tables/' + row.id + '/qr/rotate', 'POST'),
        ),
      'danger',
    ),
  ]);
}
export async function tables() {
  const rows = await all('tables'),
    manage = has('MANAGER', 'RESTAURANT_OWNER');
  return [
    stats({
      'All tables': rows.length,
      Occupied: rows.filter((r) => r.session).length,
      Available: rows.filter((r) => r.status === 'AVAILABLE').length,
    }),
    box(
      'bar',
      title('Seating'),
      manage ? btn('+ New table', () => editTable(), 'primary') : null,
    ),
    grid(
      rows.map((row) =>
        box(
          'card',
          box('top', title(row.name), badge(row.status)),
          hint(row.capacity + ' seats'),
          row.session
            ? hint('Guest access until ' + time(row.session.expiresAt))
            : null,
          actions(
            manage ? btn('QR code', () => qr(row), 'primary') : null,
            manage ? btn('Edit', () => editTable(row)) : null,
            row.session
              ? btn('Close session', () =>
                  confirmAction(
                    'Close session',
                    'End dining at ' + row.name + '?',
                    () =>
                      api(
                        'tables/sessions/' + row.session.id + '/close',
                        'POST',
                      ),
                  ),
                )
              : manage
                ? destroy('tables/' + row.id, row.name)
                : null,
          ),
        ),
      ),
      'No tables yet.',
    ),
  ];
}
function category(row) {
  modal(
    row ? 'Rename category' : 'New category',
    [text('name', 'Category name', row?.name)],
    'Save category',
    (data) =>
      api(
        'menu/categories' + (row ? '/' + row.id : ''),
        row ? 'PATCH' : 'POST',
        data,
      ),
  );
}
function dish(categories, row, categoryId) {
  if (!categories.length) throw Error('Create a category first.');
  modal(
    row ? 'Edit dish' : 'New dish',
    [
      text('name', 'Dish name', row?.name),
      field(
        'categoryId',
        'Category',
        categories.map((c) => [c.id, c.name]),
        row?.categoryId || categoryId || categories[0].id,
      ),
      field('description', 'Description', 'textarea', row?.description || '', {
        required: false,
        maxLength: 500,
      }),
      field('price', 'Price (₹)', 'text', row?.price || '', {
        inputMode: 'decimal',
        pattern: '[0-9]{1,10}([.][0-9]{1,2})?',
      }),
      field(
        'available',
        'Availability',
        [
          ['yes', 'Available'],
          ['no', 'Sold out'],
        ],
        row?.available === false ? 'no' : 'yes',
      ),
    ],
    'Save dish',
    (data) =>
      api('menu/items' + (row ? '/' + row.id : ''), row ? 'PATCH' : 'POST', {
        ...data,
        available: data.available === 'yes',
      }),
  );
}
export async function menu() {
  const [categories, items] = await Promise.all([
    all('menu/categories'),
    all('menu/items'),
  ]);
  return [
    box(
      'bar',
      hint(categories.length + ' categories · ' + items.length + ' dishes'),
      actions(
        btn('+ Category', () => category()),
        btn('+ New dish', () => dish(categories), 'primary'),
      ),
    ),
    ...categories.map((c) =>
      box(
        'sheet',
        box(
          'top',
          title(c.name),
          actions(
            btn('Add dish', () => dish(categories, null, c.id)),
            btn('Rename', () => category(c)),
            destroy('menu/categories/' + c.id, c.name),
          ),
        ),
        ...items
          .filter((i) => i.categoryId === c.id)
          .map((i) =>
            line(
              box(
                '',
                strong(i.name + ' · ' + money(i.price)),
                hint(i.description),
              ),
              actions(
                btn(
                  i.available ? 'Available' : 'Sold out',
                  () =>
                    mutate('menu/items/' + i.id, 'PATCH', {
                      available: !i.available,
                    }),
                  i.available ? 'AVAILABLE' : 'DISABLED',
                ),
                btn('Edit', () => dish(categories, i)),
                destroy('menu/items/' + i.id, i.name),
              ),
            ),
          ),
      ),
    ),
  ];
}
function employee(row) {
  modal(
    row ? 'Edit staff' : 'New staff',
    [
      text('displayName', 'Name', row?.displayName),
      ...(!row ? [email()] : []),
      field(
        'role',
        'Role',
        [
          'WAITER',
          'KITCHEN_STAFF',
          'CASHIER',
          ...(has('RESTAURANT_OWNER') ? ['MANAGER'] : []),
        ],
        row?.roles[0],
      ),
      mobile(row?.mobile ?? ''),
      ...(row
        ? [
            field(
              'active',
              'Account',
              [
                ['yes', 'Active'],
                ['no', 'Disabled'],
              ],
              row.active ? 'yes' : 'no',
            ),
          ]
        : []),
    ],
    'Save account',
    (data) => {
      if (row) data.active = data.active === 'yes';
      return api(
        'staff' + (row ? '/' + row.id : ''),
        row ? 'PATCH' : 'POST',
        data,
      );
    },
  );
}
export async function team() {
  const rows = await all('staff'),
    owner = has('RESTAURANT_OWNER') || has('MANAGER');
  return [
    box(
      'bar',
      hint(rows.length + ' staff profiles'),
      owner ? btn('+ New staff', () => employee(), 'primary') : null,
    ),
    grid(
      rows.map((r) =>
        box(
          'card',
          box(
            'top',
            strong(r.displayName),
            badge(r.active ? 'ACTIVE' : 'DISABLED'),
          ),
          hint(r.email),
          hint(r.mobile ?? 'Mobile missing'),
          hint(r.roles.map(label).join(', ')),
          owner ? btn('Edit', () => employee(r)) : null,
        ),
      ),
      'No managed staff accounts.',
    ),
  ];
}
export async function settings() {
  const r = await api('restaurant');
  return [
    box(
      'sheet',
      title(r.name),
      line('Address', r.address || 'Add your address'),
      line('Time zone', r.timeZone),
      line('Currency', 'INR'),
      has('RESTAURANT_OWNER')
        ? btn('Edit restaurant', () =>
            modal(
              'Restaurant details',
              [
                text('name', 'Name', r.name, 150),
                field('address', 'Address', 'text', r.address || '', {
                  maxLength: 300,
                  required: false,
                }),
                text('timeZone', 'IANA time zone', r.timeZone),
              ],
              'Save',
              async (data) => {
                state.restaurant = await api('restaurant', 'PATCH', data);
                $('#restaurant').textContent = state.restaurant.name;
              },
            ),
          )
        : null,
    ),
  ];
}
export async function platform() {
  const rows = await all('admin/restaurants');
  return [
    box(
      'bar',
      hint(rows.length + ' restaurants'),
      btn(
        '+ New restaurant',
        () =>
          modal(
            'Create restaurant',
            [
              text('name', 'Restaurant name', '', 150),
              text('address', 'Restaurant address', '', 300),
              text('ownerName', 'Owner full name'),
              mobile(),
              email(),
              field('logoUrl', 'Logo URL (optional)', 'url', '', {
                maxLength: 2048,
                required: false,
                pattern: 'https://.*',
              }),
              hint('The owner chooses a password via a private email link.'),
            ],
            'Create',
            async (data) => {
              if (!data.logoUrl) delete data.logoUrl;
              const result = await api('admin/restaurants', 'POST', data);
              if (!result.invitationSent)
                window.alert(
                  'Restaurant saved. Setup email unavailable. Ask the owner to use Forgot password after mail service is restored.',
                );
            },
          ),
        'primary',
      ),
    ),
    box(
      'sheet',
      ...rows.map((r) => line(strong(r.name), hint(time(r.createdAt)))),
    ),
  ];
}

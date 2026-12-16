import { PrismaClient, RoleName } from '@prisma/client';
import { hash } from 'argon2';
import { randomBytes } from 'node:crypto';

export async function demo(db: PrismaClient, platform = false) {
  if (!['development', 'test'].includes(process.env.NODE_ENV ?? ''))
    throw new Error('Only for development and tests');
  const roles: RoleName[] = platform
    ? ['SUPER_ADMIN']
    : ['RESTAURANT_OWNER', 'MANAGER', 'WAITER', 'KITCHEN_STAFF', 'CASHIER'];
  const suffix = randomBytes(5).toString('hex');
  const accounts = roles.map((role) => ({
    role,
    email: role.toLowerCase() + '-' + suffix + '@example.com',
    password: randomBytes(18).toString('base64url'),
  }));
  const users = [];
  for (const { role, email, password } of accounts) {
    users.push({
      email,
      passwordHash: await hash(password),
      roles: { create: { role: { connect: { name: role } } } },
      ...(!['RESTAURANT_OWNER', 'SUPER_ADMIN'].includes(role)
        ? { profile: { create: { displayName: role.replace('_', ' ') } } }
        : {}),
    });
  }
  const qrCode = randomBytes(32).toString('base64url');
  const restaurant = await db.restaurant.create({
    data: {
      name: platform ? 'Platform operations' : 'Birch Café',
      settings: { create: { timeZone: 'Asia/Kolkata' } },
      users: { create: users },
      ...(!platform
        ? {
            tables: {
              create: ['Garden 1', 'Window 2', 'Terrace 3', 'Courtyard 4'].map(
                (name, i) => ({
                  name,
                  capacity: i === 1 ? 2 : 4,
                  qrCode: i ? randomBytes(32).toString('base64url') : qrCode,
                }),
              ),
            },
            categories: {
              create: [
                {
                  name: 'Breakfast',
                  items: {
                    create: [
                      {
                        name: 'Masala Dosa',
                        dietary: 'VEGETARIAN',
                        description:
                          'Crispy rice crêpe, spiced potatoes and coconut chutney',
                        price: '125.50',
                      },
                      {
                        name: 'Idli Sambar',
                        description: 'Steamed rice cakes with lentil stew',
                        price: '90.00',
                      },
                      {
                        name: 'Onion Uttapam',
                        price: '110.00',
                        available: false,
                      },
                    ],
                  },
                },
                {
                  name: 'Drinks',
                  items: {
                    create: [
                      {
                        name: 'Filter Coffee',
                        dietary: 'VEGETARIAN',
                        price: '45.00',
                      },
                      { name: 'Masala Chai', price: '35.00' },
                    ],
                  },
                },
                {
                  name: 'Lunch',
                  items: {
                    create: [
                      { name: 'Vegetable Biryani', price: '195.00' },
                      { name: 'Paneer Tikka', price: '215.00' },
                    ],
                  },
                },
              ],
            },
          }
        : {}),
    },
  });
  return {
    restaurantId: restaurant.id,
    accounts,
    ...(!platform ? { qrCode } : {}),
  };
}
if (require.main === module) {
  const db = new PrismaClient();
  demo(db, process.argv.includes('--platform'))
    .then(({ accounts, qrCode }) => {
      const base = process.env.APP_BASE_URL ?? 'http://localhost:8080';
      console.log(
        JSON.stringify(
          {
            staff: base + '/staff',
            accounts,
            menu: qrCode ? base + '/api/v1/dining/scan#' + qrCode : undefined,
          },
          null,
          2,
        ),
      );
    })
    .finally(() => db.$disconnect());
}

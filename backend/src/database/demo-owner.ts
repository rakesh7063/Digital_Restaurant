import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { hash } from 'argon2';

async function createDemoOwner() {
  if (process.env.NODE_ENV !== 'development')
    throw new Error('Demo accounts require development mode');
  const db = new PrismaClient();
  try {
    const email = 'owner-' + randomUUID() + '@example.com';
    const password = randomBytes(24).toString('base64url');
    const passwordHash = await hash(password);
    await db.restaurant.create({
      data: {
        name: 'Birch Demo',
        users: {
          create: {
            email,
            passwordHash,
            roles: {
              create: { role: { connect: { name: 'RESTAURANT_OWNER' } } },
            },
          },
        },
      },
    });
    process.stdout.write(JSON.stringify({ email, password }) + '\n');
  } finally {
    await db.$disconnect();
  }
}
void createDemoOwner();

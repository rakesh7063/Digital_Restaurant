import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DiningContext } from '../table';

@Injectable()
export class CartRepository {
  lines(
    tx: Prisma.TransactionClient,
    { restaurantId, sessionId }: DiningContext,
  ) {
    return tx.cartItem.findMany({
      where: { restaurantId, sessionId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        quantity: true,
        menuItem: {
          select: { id: true, name: true, price: true, available: true },
        },
      },
    });
  }
  set(
    tx: Prisma.TransactionClient,
    { restaurantId, sessionId }: DiningContext,
    menuItemId: string,
    quantity: number,
  ) {
    const key = { restaurantId, sessionId, menuItemId };
    return tx.cartItem.upsert({
      where: { restaurantId_sessionId_menuItemId: key },
      create: { ...key, quantity },
      update: { quantity },
    });
  }
  remove(
    tx: Prisma.TransactionClient,
    { restaurantId, sessionId }: DiningContext,
    menuItemId?: string,
  ) {
    return tx.cartItem.deleteMany({
      where: { restaurantId, sessionId, menuItemId },
    });
  }
}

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
        id: true,
        variant: true,
        quantity: true,
        menuItem: {
          select: {
            sizes: true,
            extras: true,
            id: true,
            name: true,
            price: true,
            available: true,
          },
        },
      },
    });
  }
  set(
    tx: Prisma.TransactionClient,
    { restaurantId, sessionId }: DiningContext,
    menuItemId: string,
    quantity: number,
    variant: string,
  ) {
    const key = { restaurantId, sessionId, menuItemId, variant };
    return tx.cartItem.upsert({
      where: { restaurantId_sessionId_menuItemId_variant: key },
      create: { ...key, quantity },
      update: { quantity },
    });
  }
  remove(
    tx: Prisma.TransactionClient,
    { restaurantId, sessionId }: DiningContext,
    menuItemId?: string,
    lineId?: string,
  ) {
    return tx.cartItem.deleteMany({
      where: { restaurantId, sessionId, menuItemId, id: lineId },
    });
  }
}

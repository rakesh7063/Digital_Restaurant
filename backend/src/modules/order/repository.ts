import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Database } from '../../database/database.module';

export const orderFields = {
  id: true,
  number: true,
  notes: true,
  manual: true,
  rejectionReason: true,
  tableName: true,
  sessionId: true,
  createdAt: true,
  status: true,
  total: true,
  items: {
    select: {
      id: true,
      name: true,
      quantity: true,
      unitPrice: true,
      lineTotal: true,
    },
  },
} satisfies Prisma.OrderSelect;
export type OrderRow = Prisma.OrderGetPayload<{ select: typeof orderFields }>;
export function orderView(row: OrderRow) {
  return {
    ...row,
    total: row.total.toFixed(2),
    items: row.items.map((i) => ({
      ...i,
      unitPrice: i.unitPrice.toFixed(2),
      lineTotal: i.lineTotal.toFixed(2),
    })),
  };
}
@Injectable()
export class OrderRepository {
  constructor(private db: Database) {}
  async list(restaurantId: string, sessionId?: string) {
    const rows = await this.db.order.findMany({
      where: {
        restaurantId,
        sessionId,
        ...(!sessionId
          ? {
              session: { unsettled: true },
              status: { not: 'REJECTED' as const },
            }
          : {}),
      },
      orderBy: { createdAt: 'asc' },
      select: orderFields,
    });
    return rows.map(orderView);
  }
  async get(restaurantId: string, id: string, sessionId?: string) {
    return orderView(
      await this.db.order.findUniqueOrThrow({
        where: { restaurantId_id: { restaurantId, id }, sessionId },
        select: orderFields,
      }),
    );
  }
}

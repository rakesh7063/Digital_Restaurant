import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { MenuService } from '../menu';
import { TableService, DiningContext } from '../table';
import { CartRepository } from './repository';

function summary(rows: Awaited<ReturnType<CartRepository['lines']>>) {
  let subtotal = new Prisma.Decimal(0);
  let count = 0;
  const items = rows.map(({ quantity, menuItem }) => {
    const { name, price, id, available } = menuItem;
    const total = available ? price.times(quantity) : new Prisma.Decimal(0);
    subtotal = subtotal.plus(total);
    count += quantity;
    return {
      menuItemId: id,
      name,
      quantity,
      available,
      unitPrice: price.toFixed(2),
      lineTotal: total.toFixed(2),
    };
  });
  return { items, count, subtotal: subtotal.toFixed(2) };
}
@Injectable()
export class DiningService {
  constructor(
    private tables: TableService,
    private menu: MenuService,
    private cart: CartRepository,
  ) {}
  async browse(code: string) {
    const { restaurantId, ...context } = await this.tables.qrContext(code);
    return { ...context, categories: await this.menu.catalog(restaurantId) };
  }
  private read(tx: Prisma.TransactionClient, session: DiningContext) {
    return this.cart.lines(tx, session).then(summary);
  }
  current(session: DiningContext) {
    return this.tables.withSession(session, (tx) => this.read(tx, session));
  }
  set(session: DiningContext, id: string, quantity: number) {
    return this.tables.withSession(session, async (tx) => {
      await this.menu.requireAvailable(tx, session.restaurantId, id);
      await this.cart.set(tx, session, id, quantity);
      return this.read(tx, session);
    });
  }
  remove(session: DiningContext, id?: string) {
    return this.tables.withSession(session, async (tx) => {
      await this.cart.remove(tx, session, id);
      return this.read(tx, session);
    });
  }
}

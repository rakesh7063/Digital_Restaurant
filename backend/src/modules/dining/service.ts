import { createHash } from 'node:crypto';
import { Injectable, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { priceChoice, variantKey, MenuService } from '../menu';
import { TableService, DiningContext } from '../table';
import { CartRepository } from './repository';

export function summary(rows: Awaited<ReturnType<CartRepository['lines']>>) {
  let subtotal = new Prisma.Decimal(0);
  let count = 0;
  const items = rows.map(({ id: lineId, variant, quantity, menuItem }) => {
    const { id } = menuItem;
    const { name, price, valid, size, extras } = priceChoice(menuItem, variant);
    const available = menuItem.available && valid;
    const total = available ? price.times(quantity) : new Prisma.Decimal(0);
    subtotal = subtotal.plus(total);
    count += quantity;
    return {
      menuItemId: id,
      lineId,
      variant,
      size,
      extras,
      name,
      quantity,
      available,
      unitPrice: price.toFixed(2),
      lineTotal: total.toFixed(2),
    };
  });
  const quote = items.length
    ? createHash('sha256').update(JSON.stringify(items)).digest('hex')
    : undefined;
  return { items, count, subtotal: subtotal.toFixed(2), quote };
}
@Injectable()
export class DiningService {
  constructor(
    private tables: TableService,
    private menu: MenuService,
    private cart: CartRepository,
  ) {}
  async browse(code: string, slug?: string) {
    const { restaurantId, ...context } = await this.tables.qrContext(
      code,
      slug,
    );
    return { ...context, categories: await this.menu.catalog(restaurantId) };
  }
  private read(tx: Prisma.TransactionClient, session: DiningContext) {
    return this.cart.lines(tx, session).then(summary);
  }
  async checkout(
    tx: Prisma.TransactionClient,
    session: DiningContext,
    quote: string,
  ) {
    const before = await this.read(tx, session);
    if (!before.items.length || quote !== before.quote)
      throw new ConflictException('Review the updated cart');
    for (const id of before.items.map((i) => i.menuItemId).sort())
      await this.menu.requireAvailable(tx, session.restaurantId, id);
    const locked = await this.read(tx, session);
    if (locked.items.some((i) => !i.available) || locked.quote !== quote)
      throw new ConflictException('Prices changed');
    await this.cart.remove(tx, session);
    return locked;
  }
  current(session: DiningContext) {
    return this.tables.withSession(session, (tx) => this.read(tx, session));
  }
  set(
    session: DiningContext,
    id: string,
    quantity: number,
    size?: string,
    extras?: string[],
    replaceLineId?: string,
    quote?: string,
  ) {
    return this.tables.withSession(session, async (tx) => {
      if (
        await tx.bill.findUnique({
          where: {
            restaurantId_sessionId: {
              restaurantId: session.restaurantId,
              sessionId: session.sessionId,
            },
          },
        })
      )
        throw new ConflictException('Bill already issued');
      const dish = await this.menu.requireAvailable(
        tx,
        session.restaurantId,
        id,
      );
      const variant = variantKey(dish, size, extras);
      if (!priceChoice(dish, variant).valid)
        throw new ConflictException('Review the available options');
      if (replaceLineId) {
        const current = await this.read(tx, session);
        const source = current.items.find(
          (i) => i.lineId === replaceLineId && i.menuItemId === id,
        );
        if (!source || source.quantity !== quantity || current.quote !== quote)
          throw new ConflictException('Cart changed');
        const destination = current.items.find(
          (i) =>
            i.lineId !== replaceLineId &&
            i.menuItemId === id &&
            i.variant === variant,
        );
        const combined = quantity + (destination?.quantity ?? 0);
        if (combined > 99) throw new ConflictException('Too many items');
        await this.cart.remove(tx, session, undefined, replaceLineId);
        await this.cart.set(tx, session, id, combined, variant);
      } else await this.cart.set(tx, session, id, quantity, variant);
      return this.read(tx, session);
    });
  }
  remove(session: DiningContext, id?: string, lineId?: string) {
    return this.tables.withSession(session, async (tx) => {
      await this.cart.remove(tx, session, id, lineId);
      return this.read(tx, session);
    });
  }
}

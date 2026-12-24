import { checkPhotos } from './photos';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Database } from '../../database/database.module';
import { Page, windowFor } from '../../common/input';
import { ItemQuery, ItemInput, EditItem } from './dto';

const category = { id: true, name: true };
const item = {
  ...category,
  categoryId: true,
  available: true,
  price: true,
  sizes: true,
  extras: true,
  dietary: true,
  imageUrl: true,
  description: true,
  preparationMinutes: true,
  displayOrder: true,
};
const key = (restaurantId: string, id: string) => ({
  restaurantId_id: { restaurantId, id },
});
const orderBy = [{ name: 'asc' as const }, { id: 'asc' as const }];
@Injectable()
export class MenuRepository {
  constructor(private db: Database) {}
  catalog(restaurantId: string) {
    return this.db.menuCategory.findMany({
      where: { restaurantId, items: { some: {} } },
      orderBy,
      select: {
        ...category,
        items: {
          where: { restaurantId },
          orderBy: [{ displayOrder: 'asc' }, ...orderBy],
          select: item,
        },
      },
    });
  }
  async lockItem(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    id: string,
  ) {
    const rows = await tx.$queryRaw<
      {
        available: boolean;
        name: string;
        price: Prisma.Decimal;
        sizes: Prisma.JsonValue;
        extras: Prisma.JsonValue;
      }[]
    >`SELECT available, name, price, sizes, extras FROM "MenuItem"
      WHERE "restaurantId"=${restaurantId}::uuid AND id=${id}::uuid FOR SHARE`;
    return rows[0];
  }
  categories(restaurantId: string, page: Page) {
    return this.db.menuCategory.findMany({
      where: { restaurantId },
      select: category,
      orderBy,
      ...windowFor(page),
    });
  }
  category(restaurantId: string, id: string) {
    return this.db.menuCategory.findUniqueOrThrow({
      where: key(restaurantId, id),
      select: category,
    });
  }
  addCategory(restaurantId: string, name: string) {
    return this.db.menuCategory.create({
      data: { restaurantId, name },
      select: category,
    });
  }
  rename(restaurantId: string, id: string, name: string) {
    return this.db.menuCategory.update({
      where: key(restaurantId, id),
      data: { name },
      select: category,
    });
  }
  async removeCategory(restaurantId: string, id: string) {
    await this.db.menuCategory.delete({ where: key(restaurantId, id) });
  }
  items(restaurantId: string, q: ItemQuery) {
    return this.db.menuItem.findMany({
      where: { restaurantId, categoryId: q.categoryId },
      orderBy: [{ displayOrder: 'asc' }, ...orderBy],
      select: item,
      ...windowFor(q),
    });
  }
  item(restaurantId: string, id: string) {
    return this.db.menuItem.findUniqueOrThrow({
      where: key(restaurantId, id),
      select: item,
    });
  }
  async addItem(restaurantId: string, input: ItemInput) {
    return this.db.$transaction(async (tx) => {
      await checkPhotos(tx, restaurantId, [input.imageUrl]);
      const { categoryId, name, description, imageUrl, available, price } =
        input;
      return tx.menuItem.create({
        data: {
          category: { connect: key(restaurantId, categoryId) },
          name,
          description,
          sizes: input.sizes?.map((o) => ({
            name: o.name,
            price: new Prisma.Decimal(o.price).toFixed(2),
          })),
          extras: input.extras?.map((o) => ({
            name: o.name,
            price: new Prisma.Decimal(o.price).toFixed(2),
          })),
          dietary: input.dietary,
          imageUrl,
          available,
          price: new Prisma.Decimal(price),
        },
        select: item,
      });
    });
  }
  async editItem(restaurantId: string, id: string, input: EditItem) {
    return this.db.$transaction(async (tx) => {
      await checkPhotos(tx, restaurantId, [input.imageUrl]);
      const { categoryId, name, description, imageUrl, available, price } =
        input;
      return tx.menuItem.update({
        where: key(restaurantId, id),
        data: {
          category: categoryId
            ? { connect: key(restaurantId, categoryId) }
            : undefined,
          name,
          description,
          sizes: input.sizes?.map((o) => ({
            name: o.name,
            price: new Prisma.Decimal(o.price).toFixed(2),
          })),
          extras: input.extras?.map((o) => ({
            name: o.name,
            price: new Prisma.Decimal(o.price).toFixed(2),
          })),
          dietary: input.dietary,
          imageUrl,
          available,
          price: price === undefined ? undefined : new Prisma.Decimal(price),
        },
        select: item,
      });
    });
  }
  async removeItem(restaurantId: string, id: string) {
    await this.db.menuItem.delete({ where: key(restaurantId, id) });
  }
}

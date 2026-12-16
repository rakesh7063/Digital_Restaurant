import { validateOptions } from './options';
import { Prisma } from '@prisma/client';
import {
  ConflictException,
  NotFoundException,
  Injectable,
} from '@nestjs/common';
import { Page, paginate, requireChanges } from '../../common/input';
import { MenuRepository } from './repository';
import { ItemQuery, ItemInput, EditItem } from './dto';

function categoryView({ id, name }: { id: string; name: string }) {
  return { id, name };
}
function itemView(row: Awaited<ReturnType<MenuRepository['item']>>) {
  const { id, name, categoryId, description, imageUrl, available, price } = row;
  return {
    id,
    name,
    categoryId,
    description,
    ...(Array.isArray(row.sizes) && row.sizes.length
      ? { sizes: row.sizes }
      : {}),
    ...(Array.isArray(row.extras) && row.extras.length
      ? { extras: row.extras }
      : {}),
    dietary: row.dietary,
    ...(imageUrl ? { imageUrl } : {}),
    available,
    price: price.toFixed(2),
  };
}
@Injectable()
export class MenuService {
  constructor(private repo: MenuRepository) {}
  async catalog(tenant: string) {
    return (await this.repo.catalog(tenant)).map((row) => ({
      ...categoryView(row),
      items: row.items.map(itemView),
    }));
  }
  async requireAvailable(
    tx: Prisma.TransactionClient,
    tenant: string,
    id: string,
  ) {
    const item = await this.repo.lockItem(tx, tenant, id);
    if (!item) throw new NotFoundException();
    if (!item.available) throw new ConflictException('Item is unavailable');
    return item;
  }
  async categories(tenant: string, page: Page) {
    return paginate(
      (await this.repo.categories(tenant, page)).map(categoryView),
      page,
    );
  }
  async category(tenant: string, id: string) {
    return categoryView(await this.repo.category(tenant, id));
  }
  async addCategory(tenant: string, name: string) {
    return categoryView(await this.repo.addCategory(tenant, name));
  }
  async rename(tenant: string, id: string, name: string) {
    return categoryView(await this.repo.rename(tenant, id, name));
  }
  removeCategory(tenant: string, id: string) {
    return this.repo.removeCategory(tenant, id);
  }
  async items(tenant: string, q: ItemQuery) {
    return paginate((await this.repo.items(tenant, q)).map(itemView), q);
  }
  async item(tenant: string, id: string) {
    return itemView(await this.repo.item(tenant, id));
  }
  async addItem(tenant: string, input: ItemInput) {
    validateOptions(input);
    return itemView(await this.repo.addItem(tenant, input));
  }
  async editItem(tenant: string, id: string, input: EditItem) {
    requireChanges(input);
    validateOptions(input);
    return itemView(await this.repo.editItem(tenant, id, input));
  }
  removeItem(tenant: string, id: string) {
    return this.repo.removeItem(tenant, id);
  }
}

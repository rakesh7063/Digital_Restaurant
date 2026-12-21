import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Database } from '../../database/database.module';
import { Page, windowFor } from '../../common/input';
import { CreateTable, UpdateTable } from './dto';

const key = (restaurantId: string, id: string) => ({
  restaurantId_id: { restaurantId, id },
});
const live = () => ({ closedAt: null, expiresAt: { gt: new Date() } });
const occupied = () => ({
  closedAt: null,
  OR: [{ unsettled: true }, { expiresAt: { gt: new Date() } }],
});
const fields = () =>
  ({
    id: true,
    name: true,
    capacity: true,
    enabled: true,
    sessions: {
      where: occupied(),
      select: { id: true, expiresAt: true, bill: { select: { paidAt: true } } },
    },
  }) as const;
const context = {
  id: true,
  restaurantId: true,
  name: true,
  capacity: true,
  restaurant: { select: { name: true } },
} as const;
@Injectable()
export class TableRepository {
  constructor(private db: Database) {}
  list(restaurantId: string, page: Page) {
    return this.db.restaurantTable.findMany({
      where: { restaurantId },
      select: fields(),
      orderBy: { name: 'asc' },
      ...windowFor(page),
    });
  }
  get(restaurantId: string, id: string) {
    return this.db.restaurantTable.findUniqueOrThrow({
      where: key(restaurantId, id),
      select: fields(),
    });
  }
  create(
    restaurantId: string,
    { name, capacity }: CreateTable,
    qrCode: string,
  ) {
    return this.db.restaurantTable.create({
      data: { restaurantId, name, capacity, qrCode },
      select: fields(),
    });
  }
  async remove(restaurantId: string, id: string) {
    await this.db.restaurantTable.delete({ where: key(restaurantId, id) });
  }
  qr(restaurantId: string, id: string) {
    return this.db.restaurantTable.findUniqueOrThrow({
      where: key(restaurantId, id),
      select: { qrCode: true },
    });
  }
  edit(
    restaurantId: string,
    id: string,
    changes: UpdateTable,
    qrCode?: string,
  ) {
    return this.db.$transaction(async (tx) => {
      const { name, capacity, enabled } = changes;
      // Update acquires the same row lock as a public session start.
      await tx.restaurantTable.update({
        where: key(restaurantId, id),
        data: { name, capacity, enabled, qrCode },
      });
      if (enabled === false || qrCode) {
        await tx.tableSession.updateMany({
          where: {
            restaurantId,
            tableId: id,
            closedAt: null,
            unsettled: false,
          },
          data: { closedAt: new Date() },
        });
      }
      if (
        (enabled === false || qrCode) &&
        (await tx.tableSession.count({
          where: { restaurantId, tableId: id, unsettled: true },
        }))
      )
        throw new ConflictException('Settle open orders first');
      return tx.restaurantTable.findUniqueOrThrow({
        where: key(restaurantId, id),
        select: fields(),
      });
    });
  }
  preview(qrCode: string, slug?: string) {
    return this.db.restaurantTable.findUniqueOrThrow({
      where: { qrCode, enabled: true, restaurant: { enabled: true, slug } },
      select: {
        ...context,
        restaurant: {
          select: {
            name: true,
            address: true,
            logoUrl: true,
            settings: { select: { waterPrice: true } },
          },
        },
        sessions: { where: occupied(), select: { id: true } },
      },
    });
  }
  start(qrCode: string, digest: string, lifetimeMs: number, slug?: string) {
    return this.db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string; restaurantId: string }[]
      >`SELECT id,"restaurantId" FROM "RestaurantTable"
 WHERE "qrCode" = ${qrCode} AND enabled AND EXISTS (SELECT 1 FROM "Restaurant" r WHERE r.id="restaurantId" AND r.enabled AND (${slug ?? null}::text IS NULL OR r.slug=${slug ?? null})) FOR UPDATE`;
      const row = rows[0];
      if (!row) throw new NotFoundException();
      return this.claim(tx, row.restaurantId, row.id, digest, lifetimeMs);
    });
  }
  async seat(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    tableId: string,
    digest: string,
    lifetimeMs: number,
  ) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "RestaurantTable" WHERE id=${tableId}::uuid AND "restaurantId"=${restaurantId}::uuid AND enabled FOR UPDATE`;
    if (!rows.length) throw new NotFoundException();
    return this.claim(tx, restaurantId, tableId, digest, lifetimeMs);
  }
  private async claim(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    tableId: string,
    digest: string,
    lifetimeMs: number,
  ) {
    const now = new Date();
    const open = { restaurantId, tableId, closedAt: null };
    // Expiry is enforced on reads. Retire stale rows before claiming the unique slot.
    await tx.tableSession.updateMany({
      where: { ...open, unsettled: false, expiresAt: { lte: now } },
      data: { closedAt: now },
    });
    if (await tx.tableSession.findFirst({ where: open, select: { id: true } }))
      throw new ConflictException('Table is occupied');
    return tx.tableSession.create({
      data: {
        restaurantId,
        tableId,
        digest,
        expiresAt: new Date(now.getTime() + lifetimeMs),
      },
      select: sessionFields,
    });
  }
  resolve(digest: string) {
    return this.db.tableSession.findUnique({
      where: {
        digest,
        ...live(),
        table: { enabled: true, restaurant: { enabled: true } },
      },
      select: sessionFields,
    });
  }
  async lock(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    sessionId: string,
    customer: boolean,
  ) {
    const rows = await tx.$queryRaw<
      { expiresAt: Date; closedAt: Date | null }[]
    >`SELECT "expiresAt","closedAt" FROM "TableSession" WHERE "restaurantId"=${restaurantId}::uuid AND id=${sessionId}::uuid AND EXISTS (SELECT 1 FROM "Restaurant" r WHERE r.id=${restaurantId}::uuid AND r.enabled) FOR UPDATE`;
    if (!rows[0]) throw new NotFoundException();
    if (customer && (rows[0].closedAt || rows[0].expiresAt <= new Date()))
      throw new UnauthorizedException();
  }
  withSession<T>(
    restaurantId: string,
    sessionId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return this.db.$transaction(async (tx) => {
      await this.lock(tx, restaurantId, sessionId, true);
      return work(tx);
    });
  }
  async close(restaurantId: string, id: string, paidOnly = false) {
    const result = await this.db.tableSession.updateMany({
      where: {
        restaurantId,
        id,
        unsettled: false,
        ...live(),
        ...(paidOnly
          ? { bill: { is: { restaurantId, paidAt: { not: null } } } }
          : {}),
      },
      data: { closedAt: new Date() },
    });
    if (result.count !== 1) {
      if (
        await this.db.tableSession.count({
          where: { restaurantId, id, unsettled: true },
        })
      )
        throw new ConflictException('Settle open orders first');
      throw new NotFoundException();
    }
  }
}
const sessionFields = {
  id: true,
  expiresAt: true,
  table: { select: context },
} satisfies Prisma.TableSessionSelect;

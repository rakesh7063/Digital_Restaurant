import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Database } from '../../database/database.module';
import { Page, windowFor } from '../../common/input';
import { staffIdentity, staffRoles } from '../auth';

const allowed = (owner: boolean) => ({
  user: {
    roles: {
      some: {},
      every: {
        role: {
          name: { in: staffRoles.filter((r) => owner || r !== 'MANAGER') },
        },
      },
    },
  },
});
const select = { displayName: true, user: { select: staffIdentity } };
@Injectable()
export class StaffRepository {
  constructor(private db: Database) {}
  transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.db.$transaction(work);
  }
  list(restaurantId: string, page: Page, owner: boolean) {
    return this.db.staffProfile.findMany({
      where: { restaurantId, ...allowed(owner) },
      select,
      orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
      ...windowFor(page),
    });
  }
  get(
    restaurantId: string,
    userId: string,
    owner: boolean,
    tx: Prisma.TransactionClient = this.db,
  ) {
    return tx.staffProfile.findFirstOrThrow({
      where: { restaurantId, userId, ...allowed(owner) },
      select,
    });
  }
  create(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    userId: string,
    displayName: string,
  ) {
    return tx.staffProfile.create({
      data: { restaurantId, userId, displayName },
      select,
    });
  }
  rename(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    userId: string,
    displayName: string,
  ) {
    return tx.staffProfile.update({
      where: { restaurantId_userId: { restaurantId, userId } },
      data: { displayName },
    });
  }
}

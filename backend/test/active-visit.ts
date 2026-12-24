import { INestApplication } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { Database } from '../src/database/database.module';
import { TableService } from '../src/modules/table';

// Pre-migration credentials remain valid for visits already underway.
export async function activeVisit(app: INestApplication, qrCode: string) {
  const db = app.get(Database),
    tables = app.get(TableService);
  const table = await db.restaurantTable.findUniqueOrThrow({
    where: { qrCode },
  });
  const token = randomBytes(32).toString('base64url');
  const session = await db.$transaction(async (tx) => {
    const visit = await tables.seat(tx, table.restaurantId, table.id);
    await tx.tableSession.update({
      where: {
        restaurantId_id: {
          restaurantId: table.restaurantId,
          id: visit.sessionId,
        },
      },
      data: { digest: createHash('sha256').update(token).digest('hex') },
    });
    return visit;
  });
  return { ...tables.authorize(session), token };
}

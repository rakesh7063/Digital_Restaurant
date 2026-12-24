import { randomBytes, createHash } from 'node:crypto';
import { Optional } from '../../common/input';
import {
  Body,
  Controller,
  Get,
  Global,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  ConflictException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Prisma, RequestKind } from '@prisma/client';
import { IsEnum, Matches } from 'class-validator';
import { Database, DatabaseModule } from '../../database/database.module';
import { CurrentUser, CurrentTenant, Roles, Principal } from '../auth';
import {
  TableService,
  RequiresDining,
  CurrentDining,
  DiningContext,
} from '../table';
import { Updates } from './gateway';

type Change<T> = { id: string; sessionId: string; value: T; replay?: boolean };
@Injectable()
export class Operations {
  constructor(
    private db: Database,
    private events: EventEmitter2,
  ) {}
  async change<T>(
    restaurantId: string,
    actorId: string | null,
    kind: string,
    work: (tx: Prisma.TransactionClient) => Promise<Change<T>>,
  ) {
    const result = await this.db.$transaction(async (tx) => {
      const change = await work(tx);
      if (!change.replay) {
        await tx.auditLog.create({
          data: { restaurantId, actorId, action: kind, resourceId: change.id },
        });
        await tx.notification.create({
          data: {
            restaurantId,
            sessionId: change.sessionId,
            kind,
            resourceId: change.id,
          },
        });
      }
      return change;
    });
    if (!result.replay)
      this.events.emit('operations.changed', {
        restaurantId,
        sessionId: result.sessionId,
      });
    return result.value;
  }
}
class RequestInput {
  @Optional() @Matches(/^\d{1,8}\.\d{2}$/) expectedPrice?: string;
  @ApiProperty({ enum: RequestKind }) @IsEnum(RequestKind) kind!: RequestKind;
}
@Injectable()
class ServiceDesk {
  constructor(
    private db: Database,
    private tables: TableService,
    private ops: Operations,
  ) {}
  create(s: DiningContext, kind: RequestKind, expectedPrice?: string) {
    const { restaurantId, sessionId } = s;
    return this.ops.change(
      restaurantId,
      null,
      'REQUEST_' + kind,
      async (tx) => {
        await this.tables.lock(tx, restaurantId, sessionId, true);
        const bill = await tx.bill.findUnique({
          where: { restaurantId_sessionId: { restaurantId, sessionId } },
          select: { paidAt: true },
        });
        if (bill && (bill.paidAt || kind !== 'WAITER'))
          throw new ConflictException('Bill already issued');
        const waterPrice =
          kind === 'WATER'
            ? ((
                await tx.restaurantSettings.findUnique({
                  where: { restaurantId },
                  select: { waterPrice: true },
                })
              )?.waterPrice ?? new Prisma.Decimal(0))
            : new Prisma.Decimal(0);
        if (kind === 'WATER' && !waterPrice.equals(expectedPrice ?? '0'))
          throw new ConflictException('Water price changed');
        const row = await tx.serviceRequest.create({
          data: { restaurantId, sessionId, kind, waterPrice },
        });
        return { id: row.id, sessionId, value: { id: row.id, kind } };
      },
    );
  }
  async list(restaurantId: string, sessionId?: string) {
    const rows = await this.db.serviceRequest.findMany({
      where: {
        restaurantId,
        sessionId,
        resolvedAt: null,
        session: {
          closedAt: null,
          OR: [{ unsettled: true }, { expiresAt: { gt: new Date() } }],
        },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        sessionId: true,
        kind: true,
        waterPrice: true,
        acknowledgedAt: true,
        createdAt: true,
        session: { select: { table: { select: { name: true } } } },
      },
    });
    return rows.map(({ session, ...row }) => ({
      ...row,
      waterPrice: row.waterPrice.toFixed(2),
      tableName: session.table.name,
    }));
  }
  acknowledge(actor: Principal, id: string) {
    const { restaurantId } = actor;
    return this.ops.change(
      restaurantId,
      actor.id,
      'REQUEST_ACKNOWLEDGED',
      async (tx) => {
        const row = await tx.serviceRequest.findUniqueOrThrow({
          where: { restaurantId_id: { restaurantId, id } },
        });
        const acknowledgedAt = new Date();
        const result = await tx.serviceRequest.updateMany({
          where: { restaurantId, id, resolvedAt: null, acknowledgedAt: null },
          data: { acknowledgedAt },
        });
        if (!result.count)
          throw new ConflictException('Request already handled');
        return { id, sessionId: row.sessionId, value: { id, acknowledgedAt } };
      },
    );
  }
  resolve(actor: Principal, id: string, cancel = false) {
    const { restaurantId } = actor;
    return this.ops.change(
      restaurantId,
      actor.id,
      cancel ? 'WATER_CANCELLED' : 'REQUEST_RESOLVED',
      async (tx) => {
        const row = await tx.serviceRequest.findUniqueOrThrow({
          where: { restaurantId_id: { restaurantId, id } },
        });
        if (cancel && row.kind !== 'WATER')
          throw new ConflictException('Only water can be cancelled');
        const sessionId = row.sessionId;
        await this.tables.lock(tx, restaurantId, sessionId);
        const result = await tx.serviceRequest.updateMany({
          where: { restaurantId, id, resolvedAt: null },
          data: { resolvedAt: new Date() },
        });
        if (!result.count) throw new ConflictException('Already resolved');
        if (!cancel && row.kind === 'WATER' && row.waterPrice.gt(0)) {
          const session = await tx.tableSession.findUniqueOrThrow({
            where: { restaurantId_id: { restaurantId, id: sessionId } },
            select: {
              closedAt: true,
              bill: { select: { id: true } },
              table: { select: { name: true } },
            },
          });
          if (session.closedAt || session.bill)
            throw new ConflictException('Billing already closed');
          const price = row.waterPrice;
          await tx.order.create({
            data: {
              restaurantId,
              sessionId,
              requestId: id,
              quote: createHash('sha256')
                .update('water:' + id)
                .digest('hex'),
              manual: true,
              status: 'SERVED',
              tableName: session.table.name,
              number: randomBytes(5).toString('hex').toUpperCase(),
              total: price,
              items: {
                create: {
                  name: 'Water',
                  variant: 'water',
                  quantity: 1,
                  unitPrice: price,
                  lineTotal: price,
                },
              },
            },
          });
          await tx.tableSession.update({
            where: { restaurantId_id: { restaurantId, id: sessionId } },
            data: { unsettled: true },
          });
        }
        return { id, sessionId: row.sessionId, value: { id } };
      },
    );
  }
  async recent(restaurantId: string, floor: boolean) {
    const rows = await this.db.notification.findMany({
      where: { restaurantId },
      select: {
        id: true,
        kind: true,
        createdAt: true,
        resourceId: true,
        session: { select: { table: { select: { name: true } } } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 30,
    });
    const first = floor
      ? await this.db.pendingOrderRequest.findMany({
          where: {
            restaurantId,
            status: 'PENDING',
            expiresAt: { gt: new Date() },
          },
          select: {
            id: true,
            submittedAt: true,
            table: { select: { name: true } },
          },
          orderBy: { submittedAt: 'desc' },
          take: 30,
        })
      : [];
    return [
      ...first.map((r) => ({
        id: r.id,
        createdAt: r.submittedAt!,
        kind: 'FIRST_REQUEST',
        tableName: r.table.name,
      })),
      ...rows.map(({ session, ...event }) => ({
        ...event,
        tableName: session.table.name,
      })),
    ]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 30);
  }
}
@ApiTags('Service')
@ApiBearerAuth()
@Controller()
class ServiceController {
  constructor(private desk: ServiceDesk) {}
  @RequiresDining() @Post('dining/requests') request(
    @CurrentDining() s: DiningContext,
    @Body() input: RequestInput,
  ) {
    return this.desk.create(s, input.kind, input.expectedPrice);
  }
  @RequiresDining() @Get('dining/requests') mine(
    @CurrentDining() s: DiningContext,
  ) {
    return this.desk.list(s.restaurantId, s.sessionId);
  }
  @Get('requests')
  @Roles('RESTAURANT_OWNER', 'MANAGER', 'WAITER', 'CASHIER')
  list(@CurrentTenant() t: string) {
    return this.desk.list(t);
  }
  @Post('requests/:id/acknowledge')
  @Roles('RESTAURANT_OWNER', 'MANAGER', 'WAITER')
  acknowledge(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.desk.acknowledge(actor, id);
  }
  @Post('requests/:id/cancel-water')
  @Roles('RESTAURANT_OWNER', 'MANAGER', 'WAITER', 'CASHIER')
  cancelWater(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.desk.resolve(actor, id, true);
  }
  @Post('requests/:id/resolve')
  @Roles('RESTAURANT_OWNER', 'MANAGER', 'WAITER', 'CASHIER')
  resolve(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.desk.resolve(user, id);
  }
  @Get('notifications') recent(@CurrentUser() a: Principal) {
    return this.desk.recent(
      a.restaurantId,
      a.roles.some((r) =>
        ['WAITER', 'RESTAURANT_OWNER', 'MANAGER'].includes(r),
      ),
    );
  }
}
@Global()
@Module({
  imports: [DatabaseModule],
  providers: [Operations, Updates, ServiceDesk],
  controllers: [ServiceController],
  exports: [Operations],
})
export class NotificationModule {}

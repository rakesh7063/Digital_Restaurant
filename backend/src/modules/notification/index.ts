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
import { IsEnum } from 'class-validator';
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
  @ApiProperty({ enum: RequestKind }) @IsEnum(RequestKind) kind!: RequestKind;
}
@Injectable()
class ServiceDesk {
  constructor(
    private db: Database,
    private tables: TableService,
    private ops: Operations,
  ) {}
  create(s: DiningContext, kind: RequestKind) {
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
        if (bill && (bill.paidAt || kind === 'BILL'))
          throw new ConflictException('Bill already issued');
        const row = await tx.serviceRequest.create({
          data: { restaurantId, sessionId, kind },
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
        acknowledgedAt: true,
        createdAt: true,
        session: { select: { table: { select: { name: true } } } },
      },
    });
    return rows.map(({ session, ...row }) => ({
      ...row,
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
  resolve(actor: Principal, id: string) {
    const { restaurantId } = actor;
    return this.ops.change(
      restaurantId,
      actor.id,
      'REQUEST_RESOLVED',
      async (tx) => {
        const row = await tx.serviceRequest.findUniqueOrThrow({
          where: { restaurantId_id: { restaurantId, id } },
        });
        const result = await tx.serviceRequest.updateMany({
          where: { restaurantId, id, resolvedAt: null },
          data: { resolvedAt: new Date() },
        });
        if (!result.count) throw new ConflictException('Already resolved');
        return { id, sessionId: row.sessionId, value: { id } };
      },
    );
  }
  async recent(restaurantId: string) {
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
    return rows.map(({ session, ...event }) => ({
      ...event,
      tableName: session.table.name,
    }));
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
    return this.desk.create(s, input.kind);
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
  @Post('requests/:id/resolve')
  @Roles('RESTAURANT_OWNER', 'MANAGER', 'WAITER', 'CASHIER')
  resolve(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.desk.resolve(user, id);
  }
  @Get('notifications') recent(@CurrentTenant() t: string) {
    return this.desk.recent(t);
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

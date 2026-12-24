import { Verification, VerificationController } from './verification';
import { Name, Optional } from '../../common/input';
import {
  Injectable,
  Module,
  Controller,
  Get,
  Post,
  Param,
  ParseUUIDPipe,
  Body,
  ConflictException,
} from '@nestjs/common';
import { ApiTags, ApiProperty, ApiBearerAuth } from '@nestjs/swagger';
import { IsUUID, Matches } from 'class-validator';
import { OrderStatus, Prisma } from '@prisma/client';
import { MenuModule, MenuService } from '../menu';
import { ManualOrder, Reject, priceManual } from './manual';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseModule } from '../../database/database.module';
import { Roles, CurrentTenant, CurrentUser, Principal } from '../auth';
import {
  DiningContext,
  RequiresDining,
  CurrentDining,
  TableService,
} from '../table';
import { DiningService } from '../dining';
import { Operations } from '../notification';
import { OrderRepository, orderFields, orderView } from './repository';

class Submit {
  @Optional() @Name(300) notes?: string;
  @ApiProperty() @IsUUID() requestId!: string;
  @ApiProperty() @Matches(/^[a-f0-9]{64}$/) quote!: string;
}
@Injectable()
export class OrderService {
  constructor(
    private cart: DiningService,
    private menu: MenuService,
    private tables: TableService,
    private ops: Operations,
    private repo: OrderRepository,
  ) {}
  list(tenant: string, sessionId?: string) {
    return this.repo.list(tenant, sessionId);
  }
  get(tenant: string, id: string, sessionId?: string) {
    return this.repo.get(tenant, id, sessionId);
  }
  seat(actor: Principal, tableId: string) {
    return this.ops.change(
      actor.restaurantId,
      actor.id,
      'SESSION_STARTED',
      async (tx) => {
        const value = await this.tables.seat(tx, actor.restaurantId, tableId);
        return { id: value.sessionId, sessionId: value.sessionId, value };
      },
    );
  }
  submit(s: DiningContext, input: Submit) {
    return this.place({ guest: s, ...input });
  }
  manual(actor: Principal, input: ManualOrder) {
    const items = input.items
      .map(({ menuItemId, quantity, expectedPrice }) => ({
        menuItemId: menuItemId.toLowerCase(),
        quantity,
        expectedPrice,
      }))
      .sort((a, b) => a.menuItemId.localeCompare(b.menuItemId));
    const quote = createHash('sha256')
      .update(JSON.stringify({ items, notes: input.notes }))
      .digest('hex');
    return this.place({
      actor,
      items,
      notes: input.notes,
      sessionId: input.sessionId,
      requestId: input.requestId,
      quote,
    });
  }
  private place(
    input:
      | ({ guest: DiningContext } & Submit)
      | ({ actor: Principal; quote: string } & ManualOrder),
  ) {
    const { requestId, quote } = input;
    const manual = 'actor' in input;
    const { restaurantId, sessionId } = manual
      ? { restaurantId: input.actor.restaurantId, sessionId: input.sessionId }
      : input.guest;
    return this.ops.change(
      restaurantId,
      manual ? input.actor.id : null,
      'ORDER_PLACED',
      async (tx) => {
        await this.tables.lock(tx, restaurantId, sessionId, !manual);
        const prior = await tx.order.findUnique({
          where: {
            restaurantId_sessionId_requestId: {
              restaurantId,
              sessionId,
              requestId,
            },
          },
          select: { ...orderFields, quote: true },
        });
        if (prior) {
          const { quote: priorQuote, ...row } = prior;
          if (
            priorQuote !== quote ||
            row.manual !== manual ||
            row.notes !== (input.notes ?? null)
          )
            throw new ConflictException('Request already used');
          return { id: row.id, sessionId, value: orderView(row), replay: true };
        }
        if (
          await tx.bill.findUnique({
            where: { restaurantId_sessionId: { restaurantId, sessionId } },
          })
        )
          throw new ConflictException('Bill already issued');
        const session = await tx.tableSession.findUniqueOrThrow({
          where: { restaurantId_id: { restaurantId, id: sessionId } },
          select: {
            closedAt: true,
            expiresAt: true,
            table: { select: { name: true, enabled: true } },
          },
        });
        if (
          session.closedAt ||
          !session.table.enabled ||
          session.expiresAt <= new Date()
        )
          throw new ConflictException('Session ended');
        const tableName = session.table.name;
        const cart = manual
          ? await priceManual(tx, this.menu, restaurantId, input.items)
          : await this.cart.checkout(tx, input.guest, quote);
        const row = await tx.order.create({
          data: {
            restaurantId,
            sessionId,
            requestId,
            quote,
            tableName,
            manual,
            notes: input.notes,
            number: randomBytes(5).toString('hex').toUpperCase(),
            total: cart.subtotal,
            items: {
              create: cart.items.map(
                ({
                  menuItemId,
                  variant,
                  name,
                  quantity,
                  unitPrice,
                  lineTotal,
                }) => ({
                  variant,
                  menuItemId,
                  name,
                  quantity,
                  unitPrice,
                  lineTotal,
                }),
              ),
            },
          },
          select: orderFields,
        });
        await tx.tableSession.update({
          where: { restaurantId_id: { restaurantId, id: sessionId } },
          data: { unsettled: true },
        });
        return { id: row.id, sessionId, value: orderView(row) };
      },
    );
  }
  async transition(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    id: string,
    from: OrderStatus,
    to: OrderStatus,
    reason?: string,
  ) {
    const key = { restaurantId_id: { restaurantId, id } };
    const { sessionId } = await tx.order.findUniqueOrThrow({
      where: key,
      select: { sessionId: true },
    });
    await this.tables.lock(tx, restaurantId, sessionId);
    const result = await tx.order.updateMany({
      where: { restaurantId, id, status: from },
      data: { status: to, rejectionReason: reason },
    });
    if (result.count !== 1) throw new ConflictException('Order status changed');
    if (
      to === 'REJECTED' &&
      !(await tx.order.count({
        where: { restaurantId, sessionId, status: { not: 'REJECTED' } },
      }))
    ) {
      await tx.tableSession.update({
        where: { restaurantId_id: { restaurantId, id: sessionId } },
        data: { unsettled: false },
      });
    }
    return tx.order.findUniqueOrThrow({ where: key, select: orderFields });
  }
  step(
    actor: Principal,
    id: string,
    to: 'SERVED' | 'REJECTED',
    reason?: string,
  ) {
    return this.ops.change(
      actor.restaurantId,
      actor.id,
      'ORDER_' + to,
      async (tx) => {
        const row = await this.transition(
          tx,
          actor.restaurantId,
          id,
          to === 'SERVED' ? 'READY' : 'PENDING',
          to,
          reason,
        );
        return { id, sessionId: row.sessionId, value: orderView(row) };
      },
    );
  }
}
const Floor = () => Roles('RESTAURANT_OWNER', 'MANAGER', 'WAITER');
@ApiTags('Orders')
@ApiBearerAuth()
@Controller()
class Orders {
  constructor(private orders: OrderService) {}
  @Floor() @Post('tables/:id/sessions') seat(
    @CurrentUser() a: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.orders.seat(a, id);
  }
  @Floor() @Post('orders') manual(
    @CurrentUser() a: Principal,
    @Body() body: ManualOrder,
  ) {
    return this.orders.manual(a, body);
  }
  @RequiresDining() @Post('dining/orders') submit(
    @CurrentDining() s: DiningContext,
    @Body() body: Submit,
  ) {
    return this.orders.submit(s, body);
  }
  @RequiresDining() @Get('dining/orders') mine(
    @CurrentDining() s: DiningContext,
  ) {
    return this.orders.list(s.restaurantId, s.sessionId);
  }
  @RequiresDining() @Get('dining/orders/:id') one(
    @CurrentDining() s: DiningContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.orders.get(s.restaurantId, id, s.sessionId);
  }
  @Get('orders')
  @Roles('RESTAURANT_OWNER', 'MANAGER', 'WAITER', 'CASHIER')
  list(@CurrentTenant() t: string) {
    return this.orders.list(t);
  }
  @Get('orders/:id')
  @Roles('RESTAURANT_OWNER', 'MANAGER', 'WAITER', 'CASHIER')
  get(@CurrentTenant() t: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(t, id);
  }
  @Floor() @Post('orders/:id/reject') reject(
    @CurrentUser() a: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: Reject,
  ) {
    return this.orders.step(a, id, 'REJECTED', input.reason);
  }
  @Floor() @Post('orders/:id/serve') serve(
    @CurrentUser() a: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.orders.step(a, id, 'SERVED');
  }
}
@Module({
  imports: [DatabaseModule, MenuModule],
  providers: [OrderService, OrderRepository, Verification],
  controllers: [Orders, VerificationController],
  exports: [OrderService],
})
export class OrderModule {}

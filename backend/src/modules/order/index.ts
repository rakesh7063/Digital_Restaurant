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
import { randomBytes } from 'node:crypto';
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
  @ApiProperty() @IsUUID() requestId!: string;
  @ApiProperty() @Matches(/^[a-f0-9]{64}$/) quote!: string;
}
@Injectable()
export class OrderService {
  constructor(
    private cart: DiningService,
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
  submit(s: DiningContext, { requestId, quote }: Submit) {
    const { restaurantId, sessionId, tableName } = s;
    return this.ops.change(restaurantId, null, 'ORDER_PLACED', async (tx) => {
      await this.tables.lock(tx, restaurantId, sessionId, true);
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
        if (priorQuote !== quote)
          throw new ConflictException('Request already used');
        return { id: row.id, sessionId, value: orderView(row), replay: true };
      }
      if (
        await tx.bill.findUnique({
          where: { restaurantId_sessionId: { restaurantId, sessionId } },
        })
      )
        throw new ConflictException('Bill already issued');
      const cart = await this.cart.checkout(tx, s, quote);
      const row = await tx.order.create({
        data: {
          restaurantId,
          sessionId,
          requestId,
          quote,
          tableName,
          number: randomBytes(5).toString('hex').toUpperCase(),
          total: cart.subtotal,
          items: {
            create: cart.items.map(
              ({ menuItemId, name, quantity, unitPrice, lineTotal }) => ({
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
    });
  }
  async transition(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    id: string,
    from: OrderStatus,
    to: OrderStatus,
  ) {
    const key = { restaurantId_id: { restaurantId, id } };
    const { sessionId } = await tx.order.findUniqueOrThrow({
      where: key,
      select: { sessionId: true },
    });
    await this.tables.lock(tx, restaurantId, sessionId);
    const result = await tx.order.updateMany({
      where: { restaurantId, id, status: from },
      data: { status: to },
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
  step(actor: Principal, id: string, to: 'SERVED' | 'REJECTED') {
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
  ) {
    return this.orders.step(a, id, 'REJECTED');
  }
  @Floor() @Post('orders/:id/serve') serve(
    @CurrentUser() a: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.orders.step(a, id, 'SERVED');
  }
}
@Module({
  imports: [DatabaseModule],
  providers: [OrderService, OrderRepository],
  controllers: [Orders],
  exports: [OrderService],
})
export class OrderModule {}

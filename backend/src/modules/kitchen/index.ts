import {
  Injectable,
  Controller,
  Module,
  Post,
  Get,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Database, DatabaseModule } from '../../database/database.module';
import { CurrentTenant, Roles, Principal, CurrentUser } from '../auth';
import { OrderModule, OrderService } from '../order';
import { Operations } from '../notification';

@Injectable()
class KitchenService {
  constructor(
    private orders: OrderService,
    private db: Database,
    private ops: Operations,
  ) {}
  async list(restaurantId: string) {
    const rows = await this.db.kitchenTicket.findMany({
      where: {
        restaurantId,
        order: { status: { in: ['CONFIRMED', 'PREPARING', 'READY'] } },
      },
      select: {
        id: true,
        createdAt: true,
        startedAt: true,
        readyAt: true,
        order: {
          select: {
            id: true,
            number: true,
            notes: true,
            status: true,
            tableName: true,
          },
        },
        items: {
          select: { orderItem: { select: { name: true, quantity: true } } },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(({ order, items, ...row }) => ({
      ...row,
      orderId: order.id,
      number: order.number,
      notes: order.notes,
      status: order.status,
      tableName: order.tableName,
      items: items.map((i) => i.orderItem),
    }));
  }
  confirm(actor: Principal, orderId: string) {
    const { restaurantId } = actor;
    return this.ops.change(
      restaurantId,
      actor.id,
      'ORDER_CONFIRMED',
      async (tx) => {
        const order = await this.orders.transition(
          tx,
          restaurantId,
          orderId,
          'PENDING',
          'CONFIRMED',
        );
        const ticket = await tx.kitchenTicket.create({
          data: {
            restaurantId,
            orderId,
            items: { create: order.items.map((i) => ({ orderItemId: i.id })) },
          },
        });
        return {
          id: orderId,
          sessionId: order.sessionId,
          value: { id: ticket.id, orderId, status: order.status },
        };
      },
    );
  }
  step(actor: Principal, id: string, ready: boolean) {
    const { restaurantId } = actor;
    return this.ops.change(
      restaurantId,
      actor.id,
      ready ? 'FOOD_READY' : 'PREPARING',
      async (tx) => {
        const where = { restaurantId_id: { restaurantId, id } };
        const { orderId } = await tx.kitchenTicket.findUniqueOrThrow({ where });
        const order = await this.orders.transition(
          tx,
          restaurantId,
          orderId,
          ready ? 'PREPARING' : 'CONFIRMED',
          ready ? 'READY' : 'PREPARING',
        );
        await tx.kitchenTicket.update({
          where,
          data: ready ? { readyAt: new Date() } : { startedAt: new Date() },
        });
        return {
          id,
          sessionId: order.sessionId,
          value: { id, orderId, status: order.status },
        };
      },
    );
  }
}
@ApiTags('Kitchen')
@ApiBearerAuth()
@Controller()
@Roles('RESTAURANT_OWNER', 'MANAGER', 'KITCHEN_STAFF')
class Kitchen {
  constructor(private kitchen: KitchenService) {}
  @Get('kitchen/tickets') tickets(@CurrentTenant() t: string) {
    return this.kitchen.list(t);
  }
  @Post('orders/:id/confirm')
  @Roles('RESTAURANT_OWNER', 'MANAGER', 'WAITER')
  confirm(@CurrentUser() a: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.kitchen.confirm(a, id);
  }
  @Post('kitchen/tickets/:id/start') start(
    @CurrentUser() a: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.kitchen.step(a, id, false);
  }
  @Post('kitchen/tickets/:id/ready') ready(
    @CurrentUser() a: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.kitchen.step(a, id, true);
  }
}
@Module({
  imports: [DatabaseModule, OrderModule],
  providers: [KitchenService],
  controllers: [Kitchen],
})
export class KitchenModule {}

import {
  Body,
  Controller,
  Module,
  Get,
  Post,
  Injectable,
  ConflictException,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { IsUUID } from 'class-validator';
import { ApiBearerAuth, ApiTags, ApiProperty } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { DatabaseModule, Database } from '../../database/database.module';
import { Operations } from '../notification';
import { CurrentUser, Principal, CurrentTenant, Roles } from '../auth';
import {
  TableService,
  CurrentDining,
  RequiresDining,
  DiningContext,
} from '../table';

class Issue {
  @ApiProperty() @IsUUID() sessionId!: string;
}
const fields = {
  id: true,
  number: true,
  tableName: true,
  sessionId: true,
  total: true,
  paidAt: true,
  createdAt: true,
  items: {
    select: { name: true, quantity: true, unitPrice: true, lineTotal: true },
  },
  payment: { select: { method: true } },
} satisfies Prisma.BillSelect;
function view(row: Prisma.BillGetPayload<{ select: typeof fields }>) {
  return {
    ...row,
    total: row.total.toFixed(2),
    status: row.paidAt ? 'PAID' : 'OPEN',
    items: row.items.map((i) => ({
      ...i,
      unitPrice: i.unitPrice.toFixed(2),
      lineTotal: i.lineTotal.toFixed(2),
    })),
  };
}
@Injectable()
export class BillingService {
  constructor(
    private tables: TableService,
    private db: Database,
    private ops: Operations,
  ) {}
  async list(restaurantId: string, sessionId?: string) {
    const rows = await this.db.bill.findMany({
      where: {
        restaurantId,
        sessionId,
        ...(sessionId ? {} : { paidAt: null }),
      },
      select: fields,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(view);
  }
  async get(restaurantId: string, id: string) {
    return view(
      await this.db.bill.findUniqueOrThrow({
        where: { restaurantId_id: { restaurantId, id } },
        select: fields,
      }),
    );
  }
  issue(actor: Principal, sessionId: string) {
    const { restaurantId } = actor;
    return this.ops.change(
      restaurantId,
      actor.id,
      'BILL_ISSUED',
      async (tx) => {
        await this.tables.lock(tx, restaurantId, sessionId);
        const scope = { restaurantId, sessionId };
        const old = await tx.bill.findUnique({
          where: { restaurantId_sessionId: scope },
          select: fields,
        });
        if (old)
          return { id: old.id, sessionId, value: view(old), replay: true };
        const orders = await tx.order.findMany({
          where: { ...scope, status: { not: 'REJECTED' } },
          include: { items: true },
        });
        if (!orders.length || orders.some((o) => o.status !== 'SERVED'))
          throw new ConflictException('Serve all orders first');
        const total = orders.reduce(
          (sum, o) => sum.plus(o.total),
          new Prisma.Decimal(0),
        );
        const lines = orders.flatMap((o) =>
          o.items.map(({ id, name, quantity, unitPrice, lineTotal }) => ({
            orderItemId: id,
            name,
            quantity,
            unitPrice,
            lineTotal,
          })),
        );
        const bill = await tx.bill.create({
          data: {
            ...scope,
            number: randomBytes(5).toString('hex').toUpperCase(),
            total,
            tableName: orders[0].tableName,
            items: { create: lines },
          },
          select: fields,
        });
        await tx.serviceRequest.updateMany({
          where: { ...scope, kind: 'BILL', resolvedAt: null },
          data: { resolvedAt: new Date() },
        });
        return { id: bill.id, sessionId, value: view(bill) };
      },
    );
  }
}
@ApiTags('Billing')
@ApiBearerAuth()
@Controller()
class Bills {
  constructor(private service: BillingService) {}
  @Post('bills') @Roles('RESTAURANT_OWNER', 'MANAGER', 'CASHIER') create(
    @CurrentUser() a: Principal,
    @Body() body: Issue,
  ) {
    return this.service.issue(a, body.sessionId);
  }
  @Get('bills') @Roles('RESTAURANT_OWNER', 'MANAGER', 'CASHIER', 'WAITER') list(
    @CurrentTenant() t: string,
  ) {
    return this.service.list(t);
  }
  @Get('bills/:id')
  @Roles('RESTAURANT_OWNER', 'MANAGER', 'CASHIER', 'WAITER')
  one(@CurrentTenant() t: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(t, id);
  }
  @RequiresDining() @Get('dining/bills') mine(
    @CurrentDining() s: DiningContext,
  ) {
    return this.service.list(s.restaurantId, s.sessionId);
  }
}
@Module({
  imports: [DatabaseModule],
  controllers: [Bills],
  providers: [BillingService],
})
export class BillingModule {}

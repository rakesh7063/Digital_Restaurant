import {
  Controller,
  Module,
  Injectable,
  Get,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiProperty } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Optional } from '../../common/input';
import { IsDateString, Matches, IsUUID } from 'class-validator';
import { DatabaseModule, Database } from '../../database/database.module';
import { Roles, CurrentTenant, CurrentUser, Principal } from '../auth';
class Range {
  @Optional() @Matches(/^1$/) local?: string;
  @ApiProperty()
  @Matches(/^\d{4}-\d\d-\d\d$/)
  @IsDateString({ strict: true })
  from!: string;
  @ApiProperty()
  @Matches(/^\d{4}-\d\d-\d\d$/)
  @IsDateString({ strict: true })
  to!: string;
}
class DishRange extends Range {
  @Optional() @Matches(/^1$/) paid?: string;
  @Optional() @IsUUID() after?: string;
}
@Injectable()
class Reports {
  constructor(private db: Database) {}
  private async bounds(restaurantId: string, { from, to, local }: Range) {
    let gte = new Date(from),
      lt = new Date(Date.parse(to) + 86400000);
    if (lt <= gte || lt.getTime() - gte.getTime() > 366 * 86400000)
      throw new BadRequestException('Choose 1 to 366 days');
    const zone = local
      ? ((
          await this.db.restaurantSettings.findUnique({
            where: { restaurantId },
            select: { timeZone: true },
          })
        )?.timeZone ?? 'Asia/Kolkata')
      : 'UTC';
    if (local) {
      const [bounds] = await this.db.$queryRaw<
        { start: Date; end: Date }[]
      >`SELECT ${from}::date::timestamp AT TIME ZONE ${zone} AS start, (${to}::date+1)::timestamp AT TIME ZONE ${zone} AS "end"`;
      gte = bounds.start;
      lt = bounds.end;
    }

    return { gte, lt, zone };
  }

  async dishes(restaurantId: string, range: DishRange) {
    const { gte, lt, zone } = await this.bounds(restaurantId, range);
    const period = { restaurantId, createdAt: { gte, lt } };
    const itemFilter: Prisma.OrderItemWhereInput = range.paid
      ? {
          restaurantId,
          billLine: {
            is: {
              restaurantId,
              bill: { restaurantId, payment: { is: period } },
            },
          },
        }
      : { restaurantId };
    const rows = await this.db.order.findMany({
      where: range.paid
        ? { restaurantId, items: { some: itemFilter } }
        : period,
      ...(range.after
        ? {
            cursor: { restaurantId_id: { restaurantId, id: range.after } },
            skip: 1,
          }
        : {}),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 251,
      select: {
        id: true,
        createdAt: true,
        number: true,
        tableName: true,
        status: true,
        items: {
          where: itemFilter,
          orderBy: { id: 'asc' },
          select: {
            name: true,
            quantity: true,
            unitPrice: true,
            lineTotal: true,
            billLine: {
              select: {
                name: true,
                quantity: true,
                unitPrice: true,
                lineTotal: true,
                bill: {
                  select: { payment: { select: { createdAt: true } } },
                },
              },
            },
          },
        },
      },
    });
    return {
      zone,
      next: rows.length > 250 ? rows[249].id : null,
      orders: rows
        .slice(0, 250)
        .map(({ createdAt, number, tableName, status, items }) => ({
          createdAt,
          number,
          tableName,
          status,
          items: items.map((i) => {
            const line = range.paid && i.billLine ? i.billLine : i;
            return {
              name: line.name,
              quantity: line.quantity,
              unitPrice: line.unitPrice.toFixed(2),
              lineTotal: line.lineTotal.toFixed(2),
              paidAt: i.billLine?.bill.payment?.createdAt,
            };
          }),
        })),
    };
  }

  async sales(restaurantId: string, range: Range) {
    const { gte, lt, zone } = await this.bounds(restaurantId, range);
    const { from, to } = range;
    const scope = { restaurantId, createdAt: { gte, lt } };
    const [payments, methods, orders, open, top, daily, history] =
      await this.db.$transaction(
        [
          this.db.payment.aggregate({
            where: scope,
            _count: true,
            _sum: { amount: true },
          }),
          this.db.payment.groupBy({
            by: ['method'],
            orderBy: { method: 'asc' },
            where: scope,
            _count: true,
            _sum: { amount: true },
          }),
          this.db.order.groupBy({
            by: ['status'],
            orderBy: { status: 'asc' },
            where: scope,
            _count: true,
          }),
          this.db.bill.aggregate({
            where: { restaurantId, paidAt: null },
            _sum: { total: true },
            _count: true,
          }),
          this.db.billItem.groupBy({
            by: ['name', 'unitPrice'],
            where: { restaurantId, bill: { payment: { is: scope } } },
            _sum: { quantity: true, lineTotal: true },
            orderBy: [
              { _sum: { quantity: 'desc' } },
              { name: 'asc' },
              { unitPrice: 'asc' },
            ],
            take: 10,
          }),
          this.db.$queryRaw<
            { day: string; amount: Prisma.Decimal }[]
          >`SELECT to_char("createdAt" AT TIME ZONE ${zone},'YYYY-MM-DD') AS day,sum(amount) AS amount FROM "Payment" WHERE "restaurantId"=${restaurantId}::uuid AND "createdAt">=${gte} AND "createdAt"<${lt} GROUP BY 1 ORDER BY 1`,
          this.db.order.findMany({
            where: scope,
            select: {
              number: true,
              tableName: true,
              status: true,
              total: true,
              createdAt: true,
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 100,
          }),
        ],
        { isolationLevel: 'RepeatableRead' },
      );
    return {
      from,
      to,
      timeZone: zone,
      daily: daily.map((d) => ({ day: d.day, amount: d.amount.toFixed(2) })),
      history: history.map((o) => ({ ...o, total: o.total.toFixed(2) })),
      averageBill: payments._count
        ? payments._sum.amount!.div(payments._count).toFixed(2)
        : '0.00',
      revenue: payments._sum?.amount?.toFixed(2) ?? '0.00',
      paidBills: payments._count,
      outstanding: open._sum?.total?.toFixed(2) ?? '0.00',
      openBills: open._count,
      methods: methods.map((m) => ({
        method: m.method,
        count: m._count,
        amount: m._sum?.amount?.toFixed(2),
      })),
      orders: orders.map((o) => ({ status: o.status, count: o._count })),
      top: top.map((t) => ({
        name: t.name,
        quantity: t._sum?.quantity,
        priceVaries: false,
        unitPrice: t.unitPrice.toFixed(2),
        revenue: t._sum?.lineTotal?.toFixed(2),
      })),
    };
  }
  audit(restaurantId: string, owner: boolean) {
    return this.db.auditLog.findMany({
      where: { restaurantId },
      select: {
        id: true,
        action: true,
        resourceId: true,
        createdAt: true,
        actor: owner ? { select: { email: true } } : { select: { id: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
@ApiBearerAuth()
@ApiTags('Reports')
@Roles('RESTAURANT_OWNER', 'MANAGER')
@Controller('reports')
class Reporting {
  constructor(private reports: Reports) {}
  @Get('sales') sales(@CurrentTenant() tenant: string, @Query() query: Range) {
    return this.reports.sales(tenant, query);
  }
  @Get('dishes') dishes(
    @CurrentTenant() tenant: string,
    @Query() query: DishRange,
  ) {
    return this.reports.dishes(tenant, query);
  }
  @Get('audit') async audit(@CurrentUser() actor: Principal) {
    const owner = actor.roles.includes('RESTAURANT_OWNER');
    const rows = await this.reports.audit(actor.restaurantId, owner);
    return owner
      ? rows
      : rows.map((row) => ({
          ...row,
          actor: row.actor ? { email: 'Restaurant team' } : null,
        }));
  }
}
@Module({
  imports: [DatabaseModule],
  controllers: [Reporting],
  providers: [Reports],
})
export class ReportingModule {}

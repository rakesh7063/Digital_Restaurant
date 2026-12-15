import {
  Controller,
  Module,
  Injectable,
  Get,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiProperty } from '@nestjs/swagger';
import { IsDateString, Matches } from 'class-validator';
import { DatabaseModule, Database } from '../../database/database.module';
import { Roles, CurrentTenant } from '../auth';
class Range {
  @ApiProperty()
  @Matches(/^\d{4}-\d\d-\d\d$/)
  @IsDateString({ strict: true })
  from!: string;
  @ApiProperty()
  @Matches(/^\d{4}-\d\d-\d\d$/)
  @IsDateString({ strict: true })
  to!: string;
}
@Injectable()
class Reports {
  constructor(private db: Database) {}
  async sales(restaurantId: string, { from, to }: Range) {
    const gte = new Date(from),
      lt = new Date(Date.parse(to) + 86400000);
    if (lt <= gte || lt.getTime() - gte.getTime() > 366 * 86400000)
      throw new BadRequestException('Choose 1 to 366 days');
    const scope = { restaurantId, createdAt: { gte, lt } };
    const [payments, methods, orders, open, top] = await this.db.$transaction(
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
          by: ['name'],
          where: { restaurantId, bill: { payment: { is: scope } } },
          _sum: { quantity: true, lineTotal: true },
          orderBy: { _sum: { quantity: 'desc' } },
          take: 10,
        }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      from,
      to,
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
        revenue: t._sum?.lineTotal?.toFixed(2),
      })),
    };
  }
  audit(restaurantId: string) {
    return this.db.auditLog.findMany({
      where: { restaurantId },
      select: {
        id: true,
        action: true,
        resourceId: true,
        createdAt: true,
        actor: { select: { email: true } },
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
  @Get('audit') audit(@CurrentTenant() tenant: string) {
    return this.reports.audit(tenant);
  }
}
@Module({
  imports: [DatabaseModule],
  controllers: [Reporting],
  providers: [Reports],
})
export class ReportingModule {}

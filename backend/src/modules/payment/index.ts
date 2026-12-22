import {
  Controller,
  Module,
  Injectable,
  Get,
  Post,
  Body,
  ConflictException,
  Query,
} from '@nestjs/common';
import { PaymentMethod } from '@prisma/client';
import {
  ApiTags,
  ApiBearerAuth,
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import { IsEnum, IsUUID, Matches, IsOptional } from 'class-validator';
import { Database, DatabaseModule } from '../../database/database.module';
import { Page, paginate, windowFor } from '../../common/input';
import { CurrentTenant, CurrentUser, Principal, Roles } from '../auth';
import { Operations } from '../notification';
import { TableService } from '../table';

class RecordPayment {
  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,63}$/)
  reference?: string;
  @ApiProperty() @IsUUID() billId!: string;
  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;
  @ApiProperty({ example: '251.00' })
  @Matches(/^\d{1,16}\.\d{2}$/)
  amount!: string;
}
@Injectable()
class PaymentService {
  constructor(
    private db: Database,
    private ops: Operations,
    private tables: TableService,
  ) {}
  record(
    actor: Principal,
    { billId, method, amount, reference }: RecordPayment,
  ) {
    const { restaurantId } = actor;
    return this.ops.change(
      restaurantId,
      actor.id,
      'PAYMENT_RECORDED',
      async (tx) => {
        const bill = await tx.bill.findUniqueOrThrow({
          where: { restaurantId_id: { restaurantId, id: billId } },
        });
        const { sessionId } = bill;
        await this.tables.lock(tx, restaurantId, sessionId);
        if (!bill.total.equals(amount))
          throw new ConflictException('Payment must match the bill');
        const result = await tx.bill.updateMany({
          where: { restaurantId, id: billId, paidAt: null },
          data: { paidAt: new Date() },
        });
        if (!result.count) throw new ConflictException('Already paid');
        const row = await tx.payment.create({
          data: {
            restaurantId,
            billId,
            amount: bill.total,
            method,
            reference: reference?.trim(),
            recordedBy: actor.id,
          },
        });
        await tx.tableSession.update({
          where: { restaurantId_id: { restaurantId, id: sessionId } },
          data: { unsettled: false, closedAt: row.createdAt },
        });
        await tx.serviceRequest.updateMany({
          where: { restaurantId, sessionId, resolvedAt: null },
          data: { resolvedAt: new Date() },
        });
        return {
          id: row.id,
          sessionId,
          value: {
            id: row.id,
            billId,
            amount: row.amount.toFixed(2),
            method,
            createdAt: row.createdAt,
          },
        };
      },
    );
  }
  async list(restaurantId: string, page: Page) {
    const rows = await this.db.payment.findMany({
      where: { restaurantId },
      select: {
        id: true,
        billId: true,
        amount: true,
        method: true,
        createdAt: true,
        bill: { select: { number: true, tableName: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...windowFor(page),
    });
    return paginate(
      rows.map((row) => ({ ...row, amount: row.amount.toFixed(2) })),
      page,
    );
  }
}
@ApiBearerAuth()
@ApiTags('Manual payments')
@Controller('payments')
@Roles('RESTAURANT_OWNER', 'MANAGER', 'CASHIER')
class Payments {
  constructor(private service: PaymentService) {}
  @Post() record(@CurrentUser() a: Principal, @Body() body: RecordPayment) {
    return this.service.record(a, body);
  }
  @Get() list(@CurrentTenant() t: string, @Query() page: Page) {
    return this.service.list(t, page);
  }
}
@Module({
  imports: [DatabaseModule],
  providers: [PaymentService],
  controllers: [Payments],
})
export class PaymentModule {}

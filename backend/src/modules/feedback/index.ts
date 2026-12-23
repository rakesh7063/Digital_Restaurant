import { z } from 'zod';
import { Optional } from '../../common/input';
import { BillingService, BillingModule } from '../billing';
import {
  Body,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  ParseUUIDPipe,
  Header,
  DynamicModule,
  Module,
  Inject,
  UnauthorizedException,
  NotFoundException,
  ConflictException,
  BadRequestException,
  UseGuards,
} from '@nestjs/common';
import {
  IsInt,
  IsString,
  IsUUID,
  Min,
  Max,
  MaxLength,
  IsIn,
  Matches,
} from 'class-validator';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { EventEmitter2 } from '@nestjs/event-emitter';
import QRCode from 'qrcode';
import { Database, DatabaseModule } from '../../database/database.module';
import { CurrentUser, CurrentTenant, Principal, Public, Roles } from '../auth';
import { MenuModule, MenuService } from '../menu';

const receiptClaims = z.object({
  tenant: z.uuid(),
  sub: z.uuid(),
  exp: z.number().int(),
});
class Proof {
  @IsString() @MaxLength(1024) token!: string;
}
class Score extends Proof {
  @IsInt() @Min(1) @Max(5) stars!: number;
}
class VisitScore extends Score {
  @Optional()
  @IsString()
  @MaxLength(500)
  @Matches(/^[^\u0000]*$/)
  comment?: string;
}
class DishScore extends Score {
  @IsUUID() menuItemId!: string;
}
class Update {
  @IsIn(['ACKNOWLEDGED', 'INVESTIGATING', 'RESOLVED']) status!:
    'ACKNOWLEDGED' | 'INVESTIGATING' | 'RESOLVED';
}
class Settings {
  @IsIn([true]) verified!: boolean;
  @IsInt() @Min(1) @Max(10000) minRatings!: number;
  @MaxLength(512)
  @Matches(
    /^(?:https:\/\/(?:g\.page\/r\/[\w-]+\/review|search\.google\.com\/local\/writereview\?placeid=[\w-]+))?$/,
  )
  googleReviewUrl!: string;
}
@Controller()
class Feedback {
  constructor(
    private billing: BillingService,
    private db: Database,
    private jwt: JwtService,
    private events: EventEmitter2,
    private menu: MenuService,
    @Inject('FEEDBACK_BASE') private base: string,
  ) {}
  private async settled(token: string) {
    let proof: { tenant: string; sub: string };
    try {
      proof = receiptClaims.parse(
        await this.jwt.verifyAsync(token, {
          issuer: 'restaurant-api',
          audience: 'paid-feedback',
          algorithms: ['HS256'],
        }),
      );
    } catch {
      throw new UnauthorizedException();
    }
    const restaurantId = proof.tenant;
    const bill = await this.db.bill.findFirst({
      where: {
        restaurantId,
        sessionId: proof.sub,
        paidAt: { not: null },
        session: { table: { restaurant: { enabled: true } } },
        payment: {
          is: {
            restaurantId,
            createdAt: { gt: new Date(Date.now() - 86400000) },
          },
        },
      },
      select: {
        id: true,
        total: true,
        number: true,
        session: {
          select: {
            table: {
              select: {
                restaurant: {
                  select: {
                    name: true,
                    address: true,
                    logoUrl: true,
                    googleReviewUrl: true,
                  },
                },
              },
            },
          },
        },
        payment: {
          select: {
            rating: {
              select: { stars: true, dishes: { select: { menuItemId: true } } },
            },
          },
        },
        items: {
          where: { restaurantId },
          select: {
            name: true,
            orderItem: {
              select: { menuItemId: true, order: { select: { status: true } } },
            },
          },
        },
      },
    });
    if (!bill?.payment) throw new NotFoundException('Paid bill unavailable');
    const dishes = new Map<string, string>();
    for (const i of bill.items)
      if (i.orderItem.menuItemId && i.orderItem.order.status === 'SERVED')
        dishes.set(i.orderItem.menuItemId, i.name.split(' / ')[0]);
    return {
      restaurantId,
      billId: bill.id,
      amount: bill.total.toFixed(2),
      number: bill.number,
      restaurant: bill.session.table.restaurant,
      rating: bill.payment.rating,
      dishes,
    };
  }
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('feedback/receipt')
  @Header('Cache-Control', 'no-store')
  async receipt(@Body() input: Proof) {
    const { restaurantId, billId, amount, number, restaurant, rating, dishes } =
      await this.settled(input.token);
    return {
      amount,
      number,
      bill: await this.billing.get(restaurantId, billId),
      ...restaurant,
      stars: rating?.stars ?? null,
      dishes: Array.from(dishes, ([id, name]) => ({ id, name })).filter(
        (d) => !rating?.dishes.some((r) => r.menuItemId === d.id),
      ),
    };
  }
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('feedback/rating')
  async rate(@Body() input: VisitScore) {
    const { restaurantId, billId } = await this.settled(input.token);
    const stars = input.stars,
      status = stars <= 2 ? 'OPEN' : stars === 3 ? 'REVIEW' : 'POSITIVE';
    await this.db.$transaction(async (tx) => {
      const result = await tx.visitRating.createMany({
        data: [
          {
            restaurantId,
            billId,
            stars,
            status,
            comment: input.comment?.trim() || null,
          },
        ],
        skipDuplicates: true,
      });
      if (!result.count) throw new ConflictException('Bill already rated');
      await tx.auditLog.create({
        data: {
          restaurantId,
          resourceId: billId,
          action: status === 'OPEN' ? 'COMPLAINT_OPENED' : 'BILL_RATED',
        },
      });
    });
    if (status === 'OPEN') this.events.emit('feedback.complaint', restaurantId);
    return { saved: true };
  }
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('feedback/dish')
  async dish(@Body() input: DishScore) {
    const { restaurantId, billId, rating, dishes } = await this.settled(
      input.token,
    );
    if (!rating || !dishes.has(input.menuItemId))
      throw new BadRequestException(
        'Rate the bill first and select a purchased dish',
      );
    await this.db.$transaction(async (tx) => {
      const result = await tx.dishRating.createMany({
        data: [
          {
            restaurantId,
            billId,
            menuItemId: input.menuItemId,
            stars: input.stars,
          },
        ],
        skipDuplicates: true,
      });
      if (!result.count) throw new ConflictException('Dish already rated');
      await tx.auditLog.create({
        data: { restaurantId, resourceId: billId, action: 'DISH_RATED' },
      });
    });
    return { saved: true };
  }
  @Public()
  @UseGuards(ThrottlerGuard)
  @Get('public/menu/:slug')
  @Header('Cache-Control', 'no-store')
  async browse(@Param('slug') slug: string) {
    const r = await this.db.restaurant.findFirst({
      where: { slug, enabled: true },
      select: { id: true, name: true, address: true, logoUrl: true },
    });
    if (!r) throw new NotFoundException();
    return {
      restaurantName: r.name,
      address: r.address ?? undefined,
      logoUrl: r.logoUrl ?? undefined,
      categories: await this.menu.catalog(r.id),
    };
  }
  @Get('feedback/dashboard')
  @Roles('RESTAURANT_OWNER')
  async dashboard(@CurrentTenant() restaurantId: string) {
    const where = { restaurantId };
    const [restaurant, distribution, cases, categories] = await Promise.all([
      this.db.restaurant.findUniqueOrThrow({
        where: { id: restaurantId },
        select: {
          name: true,
          slug: true,
          minRatings: true,
          googleReviewUrl: true,
        },
      }),
      this.db.visitRating.groupBy({ where, by: ['stars'], _count: true }),
      this.db.visitRating.findMany({
        where: {
          restaurantId,
          OR: [{ stars: { lte: 3 } }, { comment: { not: null } }],
        },
        orderBy: { createdAt: 'desc' },
        select: {
          billId: true,
          comment: true,
          stars: true,
          status: true,
          createdAt: true,
          payment: {
            select: { bill: { select: { number: true, tableName: true } } },
          },
        },
      }),
      this.menu.catalog(restaurantId, true),
    ]);
    const url = new URL(
      '/menu/' + encodeURIComponent(restaurant.slug),
      this.base,
    ).href;
    return {
      ...restaurant,
      url,
      qr: await QRCode.toDataURL(url, { width: 512, margin: 4 }),
      distribution: distribution.map((r) => ({
        stars: r.stars,
        count: r._count,
      })),
      cases: cases.map(({ payment, ...c }) => ({ ...c, ...payment.bill })),
      dishes: categories.flatMap((c) => c.items),
    };
  }
  @Patch('feedback/settings')
  @Roles('RESTAURANT_OWNER')
  async configure(@CurrentUser() a: Principal, @Body() body: Settings) {
    const restaurantId = a.restaurantId;
    await this.db.$transaction([
      this.db.restaurant.update({
        where: { id: restaurantId },
        data: {
          minRatings: body.minRatings,
          googleReviewUrl: body.googleReviewUrl || null,
        },
      }),
      this.db.auditLog.create({
        data: {
          restaurantId,
          actorId: a.id,
          resourceId: restaurantId,
          action: 'RATING_SETTINGS_UPDATED',
        },
      }),
    ]);
    return { saved: true };
  }
  @Patch('feedback/complaints/:id')
  @Roles('RESTAURANT_OWNER')
  async update(
    @CurrentUser() a: Principal,
    @Param('id', ParseUUIDPipe) billId: string,
    @Body() input: Update,
  ) {
    const restaurantId = a.restaurantId,
      status = input.status;
    const previous = {
      ACKNOWLEDGED: 'OPEN',
      INVESTIGATING: 'ACKNOWLEDGED',
      RESOLVED: 'INVESTIGATING',
    }[status];
    await this.db.$transaction(async (tx) => {
      const result = await tx.visitRating.updateMany({
        where: { restaurantId, billId, status: previous, stars: { lte: 2 } },
        data: { status },
      });
      if (!result.count)
        throw new ConflictException('Complaint unavailable or changed');
      await tx.auditLog.create({
        data: {
          restaurantId,
          actorId: a.id,
          resourceId: billId,
          action: 'COMPLAINT_' + status,
        },
      });
    });
    return { saved: true };
  }
}
@Module({})
export class FeedbackModule {
  static register(base: string): DynamicModule {
    return {
      module: FeedbackModule,
      imports: [
        DatabaseModule,
        BillingModule,
        MenuModule,
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }]),
      ],
      controllers: [Feedback],
      providers: [{ provide: 'FEEDBACK_BASE', useValue: base }],
    };
  }
}

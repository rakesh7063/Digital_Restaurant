import { randomBytes } from 'node:crypto';
import {
  Controller,
  Get,
  Post,
  Body,
  Injectable,
  Module,
  Query,
  Patch,
  Param,
  ParseUUIDPipe,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiProperty } from '@nestjs/swagger';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import {
  IsInt,
  IsBoolean,
  IsIn,
  IsDateString,
  Min,
  IsEmail,
  IsUrl,
  Matches,
  MaxLength,
} from 'class-validator';
import { hash } from 'argon2';
import { Page, Name, Optional, windowFor, paginate } from '../../common/input';
import { Database, DatabaseModule } from '../../database/database.module';
import { Recovery, Roles, CurrentUser, Principal } from '../auth';

class Provision {
  @Name() ownerName!: string;
  @Name(300) address!: string;
  @ApiProperty() @Matches(/^(?:[+]91)?[6-9][0-9]{9}$/) mobile!: string;
  @Name(150) name!: string;
  @Optional()
  @ApiProperty({ required: false, maxLength: 63 })
  slug?: string;
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
  @Optional()
  @ApiProperty({ required: false, format: 'uri', maxLength: 2048 })
  @MaxLength(2048)
  @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true })
  logoUrl?: string;
}
class Change {
  @ApiProperty() @IsInt() @Min(0) version!: number;
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @Name(60) plan!: string;
  @ApiProperty()
  @IsIn(['NONE', 'TRIAL', 'ACTIVE', 'EXPIRED', 'CANCELLED'])
  subscription!: string;
  @Optional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  trialEnd?: string;
}
const tenants: Prisma.RestaurantWhereInput = {
  users: { none: { roles: { some: { role: { name: 'SUPER_ADMIN' } } } } },
};
const fields = {
  id: true,
  name: true,
  slug: true,
  logoUrl: true,
  enabled: true,
  adminVersion: true,
  plan: true,
  subscription: true,
  trialEnd: true,
  createdAt: true,
} as const;
// Trial dates are calendar labels persisted as UTC midnight.
const midnight = () =>
  new Date(
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(
      new Date(),
    ),
  );
function view(row: Prisma.RestaurantGetPayload<{ select: typeof fields }>) {
  return { ...row, trialEnd: row.trialEnd?.toISOString().slice(0, 10) ?? null };
}
@Injectable()
class AdminService {
  constructor(
    private db: Database,
    private events: EventEmitter2,
    private recovery: Recovery,
  ) {}
  // Platform directory only. No access to another tenant's operational records.
  async directory(page: Page) {
    const rows = await this.db.restaurant.findMany({
      where: tenants,
      select: fields,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...windowFor(page),
    });
    return paginate(rows.map(view), page);
  }
  async summary() {
    const today = midnight();
    const count = (where: Prisma.RestaurantWhereInput) =>
      this.db.restaurant.count({ where: { ...tenants, ...where } });
    const [total, active, trials, expired, subscribed] =
      await this.db.$transaction(
        [
          count({}),
          count({ enabled: true }),
          count({ subscription: 'TRIAL', trialEnd: { gte: today } }),
          count({
            OR: [
              { subscription: 'TRIAL', trialEnd: { lt: today } },
              { subscription: 'EXPIRED' },
            ],
          }),
          count({ subscription: 'ACTIVE' }),
        ],
        { isolationLevel: 'RepeatableRead' },
      );
    return {
      total,
      active,
      suspended: total - active,
      trials,
      expired,
      subscribed,
      asOf: today.toISOString().slice(0, 10),
    };
  }
  async detail(actor: Principal, id: string) {
    const row = await this.db.restaurant.findUniqueOrThrow({
      where: { id, AND: [tenants] },
      select: {
        ...fields,
        users: {
          where: {
            restaurantId: id,
            roles: { some: { role: { name: 'RESTAURANT_OWNER' } } },
          },
          select: { email: true, active: true, fullName: true, mobile: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    const audit = await this.db.auditLog.findMany({
      where: {
        restaurantId: actor.restaurantId,
        resourceId: id,
        action: { startsWith: 'TENANT_' },
      },
      select: {
        action: true,
        createdAt: true,
        actor: { select: { email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const { users, ...business } = row;
    return { ...view(business), owners: users, audit };
  }
  async change(actor: Principal, id: string, input: Change) {
    if ((input.subscription === 'TRIAL') !== !!input.trialEnd)
      throw new BadRequestException('A trial requires an end date');
    const { version, plan, subscription, enabled } = input;
    const trialEnd = input.trialEnd ? new Date(input.trialEnd) : null;
    const result = await this.db.$transaction(async (tx) => {
      const before = await tx.restaurant.findUniqueOrThrow({
        where: { id, AND: [tenants] },
        select: fields,
      });
      const changes: string[] = [];
      if (before.enabled !== enabled)
        changes.push(enabled ? 'TENANT_ACTIVATED' : 'TENANT_SUSPENDED');
      if (before.plan !== plan) changes.push('TENANT_PLAN_CHANGED');
      if (
        before.subscription !== subscription ||
        before.trialEnd?.getTime() !== trialEnd?.getTime()
      )
        changes.push('TENANT_SUBSCRIPTION_CHANGED');
      if (before.adminVersion !== version)
        throw new ConflictException('Reload restaurant');
      if (!changes.length) throw new BadRequestException('No changes');
      const update = await tx.restaurant.updateMany({
        where: { id, ...tenants, adminVersion: version },
        data: {
          plan,
          subscription,
          enabled,
          trialEnd,
          adminVersion: { increment: 1 },
        },
      });
      if (!update.count) throw new ConflictException('Reload restaurant');
      if (!enabled) {
        await tx.user.updateMany({
          where: { restaurantId: id },
          data: { resetDigest: null, resetExpiresAt: null },
        });
        await tx.refreshToken.updateMany({
          where: { restaurantId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await tx.auditLog.createMany({
        data: changes.map((action) => ({
          restaurantId: actor.restaurantId,
          actorId: actor.id,
          action,
          resourceId: id,
        })),
      });
      return view(
        await tx.restaurant.findUniqueOrThrow({
          where: { id },
          select: fields,
        }),
      );
    });
    if (!enabled) this.events.emit('platform.suspended', id);
    return result;
  }
  async create(actor: Principal, input: Provision) {
    if (input.slug !== undefined) {
      if (
        typeof input.slug !== 'string' ||
        input.slug.length > 63 ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)
      )
        throw new BadRequestException(
          'Use 1-63 lowercase letters or digits separated by single hyphens.',
        );
      if (
        'admin api app assets auth billing book-demo dashboard demo dining docs guest health kitchen login logout menu notifications orders owner platform privacy public r register reports root settings signup socket staff support tables terms www'
          .split(' ')
          .includes(input.slug)
      )
        throw new BadRequestException('This restaurant slug is reserved.');
    }
    const passwordHash = await hash(randomBytes(32));
    const created = await this.db
      .$transaction(async (tx) => {
        const row = await tx.restaurant.create({
          data: {
            name: input.name,
            slug: input.slug,
            address: input.address,
            logoUrl: input.logoUrl,
            settings: { create: {} },
            users: {
              create: {
                email: input.email.toLowerCase(),
                fullName: input.ownerName,
                mobile: input.mobile,
                passwordHash,
                roles: {
                  create: { role: { connect: { name: 'RESTAURANT_OWNER' } } },
                },
              },
            },
          },
        });
        await tx.auditLog.create({
          data: {
            restaurantId: actor.restaurantId,
            actorId: actor.id,
            action: 'TENANT_CREATED',
            resourceId: row.id,
          },
        });
        return { id: row.id, name: row.name };
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        )
          throw new ConflictException(
            String(error.meta?.target).includes('slug')
              ? 'This restaurant slug is already in use.'
              : 'This owner email is already in use.',
          );
        throw error;
      });
    return {
      ...created,
      invitationSent: await this.recovery.send(input.email, true),
    };
  }
}
@ApiTags('Platform administration')
@ApiBearerAuth()
@Roles('SUPER_ADMIN')
@Controller('admin/restaurants')
class Admin {
  constructor(private service: AdminService) {}
  @Get() directory(@Query() page: Page) {
    return this.service.directory(page);
  }
  @Get('summary') summary() {
    return this.service.summary();
  }
  @Get(':id') detail(
    @CurrentUser() a: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.detail(a, id);
  }
  @Patch(':id') change(
    @CurrentUser() a: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: Change,
  ) {
    return this.service.change(a, id, input);
  }
  @Post() provision(@CurrentUser() a: Principal, @Body() body: Provision) {
    return this.service.create(a, body);
  }
}
@Module({
  imports: [DatabaseModule],
  controllers: [Admin],
  providers: [AdminService],
})
export class AdminModule {}

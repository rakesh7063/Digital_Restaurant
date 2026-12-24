import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpException,
  Injectable,
  Ip,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UnauthorizedException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PendingOrderRequest, Prisma } from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  Equals,
  IsBoolean,
  IsInt,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { Database } from '../../database/database.module';
import { Name, Optional } from '../../common/input';
import { CurrentTenant, CurrentUser, Principal, Public, Roles } from '../auth';
import { TableService, Scan } from '../table';
import { Quantity, summary } from '../dining';
import { priceChoice, variantKey } from '../menu';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
const key = (restaurantId: string, id: string) => ({
  restaurantId_id: { restaurantId, id },
});
const floor = () => Roles('WAITER', 'MANAGER', 'RESTAURANT_OWNER');
type Tx = Prisma.TransactionClient;
type Row = PendingOrderRequest;
type Line = {
  lineId: string;
  menuItemId: string;
  quantity: number;
  variant: string;
};
class Open extends Scan {
  @IsUUID() browser!: string;
  @Optional() @IsBoolean() joining?: boolean;
}
class Submit {
  @IsUUID() requestId!: string;
  @Matches(/^[a-f0-9]{64}$/) quote!: string;
  @Optional() @Name(300) notes?: string;
}
class Confirm {
  @Equals(true) present!: boolean;
}
class Settings {
  @IsInt() @Min(1) @Max(15) minutes!: number;
}
function credential(header?: string) {
  if (!header || !/^Bearer [\w-]{43}$/.test(header))
    throw new UnauthorizedException();
  return hash(header.slice(7));
}
const lines = (row: Row) => row.items as unknown as Line[];
const json = (value: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(value));

@Injectable()
export class Verification implements OnModuleInit, OnModuleDestroy {
  constructor(
    private db: Database,
    private tables: TableService,
    private events: EventEmitter2,
  ) {}
  private timer?: NodeJS.Timeout;
  private limits = new Map<string, number>();
  private window = 0;
  private limit(id: string, max: number) {
    const now = Math.floor(Date.now() / 60000);
    if (this.window !== now) {
      this.window = now;
      this.limits.clear();
    }
    const n = (this.limits.get(id) ?? 0) + 1;
    if (n > max || this.limits.size > 50000)
      throw new HttpException('Please wait a minute before retrying.', 429);
    this.limits.set(id, n);
  }
  onModuleInit() {
    this.timer = setInterval(() => {
      void this.sweep().catch(() => console.warn('First order cleanup failed'));
    }, 15000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  private emit(r: Row) {
    this.events.emit('first.changed', {
      restaurantId: r.restaurantId,
      id: r.id,
      status: r.status,
    });
  }
  async sweep() {
    const now = new Date();
    const due = await this.db.$transaction(async (tx) => {
      const expired = await tx.pendingOrderRequest.updateManyAndReturn({
        where: { status: 'PENDING', expiresAt: { lte: now } },
        data: { status: 'EXPIRED', reason: 'Request expired' },
      });
      await tx.pendingOrderRequest.deleteMany({
        where: {
          OR: [
            { status: 'DRAFT', expiresAt: { lte: now } },
            {
              status: { in: ['REJECTED', 'EXPIRED', 'APPROVED'] },
              expiresAt: { lt: new Date(Date.now() - 7 * 86400000) },
            },
          ],
        },
      });
      return expired;
    });
    due.forEach((r) => this.emit(r));
  }
  async open(input: Open, ip: string) {
    this.limit('ip:' + ip, 300);
    const browser = hash(input.browser.toLowerCase());
    this.limit(browser, 10);
    const token = secret(),
      accessKey = secret();
    const joining = input.joining === true;
    const row = await this.db.$transaction(async (tx) => {
      const table = await tx.restaurantTable.findUniqueOrThrow({
        where: {
          qrCode: input.code,
          enabled: true,
          restaurant: { enabled: true, slug: input.slug },
        },
        select: {
          id: true,
          name: true,
          restaurantId: true,
          restaurant: { select: { name: true, approvalMinutes: true } },
          sessions: {
            where: {
              closedAt: null,
              OR: [{ unsettled: true }, { expiresAt: { gt: new Date() } }],
            },
            select: {
              id: true,
              expiresAt: true,
              bill: { select: { id: true } },
            },
          },
        },
      });
      const { restaurantId } = table;
      const session = table.sessions[0];
      if (
        joining !== !!session ||
        (session && (session.expiresAt <= new Date() || session.bill))
      )
        throw new ConflictException('Table status changed');
      if (joining) await this.guardPending(tx, restaurantId, table.id, browser);
      const count = await tx.pendingOrderRequest.count({
        where: {
          restaurantId,
          browser,
          createdAt: { gt: new Date(Date.now() - 60000) },
        },
      });
      if (count >= 10) throw new HttpException('Too many attempts', 429);
      const r = await tx.pendingOrderRequest.create({
        data: {
          restaurantId,
          tableId: table.id,
          qrDigest: hash(input.code),
          digest: hash(token),
          sessionDigest: hash(accessKey),
          browser,
          reference: randomBytes(4).toString('hex').toUpperCase(),
          joining,
          sessionId: session?.id,
          status: joining ? 'PENDING' : 'DRAFT',
          submittedAt: joining ? new Date() : null,
          expiresAt: new Date(
            Date.now() +
              60000 * (joining ? table.restaurant.approvalMinutes : 60),
          ),
        },
      });
      return {
        r,
        tableName: table.name,
        restaurantName: table.restaurant.name,
      };
    });
    if (joining) this.emit(row.r);
    const { r, tableName, restaurantName } = row;
    return {
      draft: true,
      sessionId: r.id,
      restaurantId: r.restaurantId,
      tableId: r.tableId,
      tableName,
      restaurantName,
      expiresAt: r.expiresAt,
      token,
      accessKey,
    };
  }
  private async own(tx: Tx, auth: string, write = false) {
    const digest = credential(auth);
    if (write) {
      this.limit('edit:' + digest, 150);
      await tx.$queryRaw`SELECT id FROM "PendingOrderRequest" WHERE digest=${digest} FOR UPDATE`;
    }
    const r = await tx.pendingOrderRequest.findUnique({
      where: {
        digest,
        table: { enabled: true, restaurant: { enabled: true } },
      },
      include: {
        table: {
          select: {
            qrCode: true,
            restaurant: { select: { approvalMinutes: true } },
          },
        },
      },
    });
    if (!r || r.qrDigest !== hash(r.table.qrCode))
      throw new UnauthorizedException();
    return r;
  }
  private async price(tx: Tx, restaurantId: string, items: Line[]) {
    const ids = items.map((l) => l.menuItemId);
    if (ids.length)
      await tx.$queryRaw`SELECT id FROM "MenuItem" WHERE "restaurantId"=${restaurantId}::uuid AND id IN (${Prisma.join(ids.map((i) => Prisma.sql`${i}::uuid`))}) ORDER BY id FOR SHARE`;
    const menu = await tx.menuItem.findMany({
      where: { restaurantId, id: { in: ids } },
    });
    const basket = summary(
      items.map((l) => ({
        id: l.lineId,
        variant: l.variant,
        quantity: l.quantity,
        menuItem: menu.find((d) => d.id === l.menuItemId) ?? {
          id: l.menuItemId,
          name: 'Removed dish',
          price: new Prisma.Decimal(0),
          available: false,
          sizes: [],
          extras: [],
        },
      })),
    );
    await tx.$queryRaw`SELECT 1 FROM "RestaurantSettings" WHERE "restaurantId"=${restaurantId}::uuid FOR SHARE`;
    const rates = await tx.restaurantSettings.findUnique({
      where: { restaurantId },
    });
    const rate = (value: Prisma.Decimal, bps = 0) =>
      value
        .mul(bps)
        .div(10000)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const base = new Prisma.Decimal(basket.subtotal);
    const discount = rate(base, rates?.discountBps),
      net = base.minus(discount),
      tax = rate(net, rates?.taxBps);
    return {
      ...basket,
      discount: discount.toFixed(2),
      tax: tax.toFixed(2),
      estimatedTotal: net.plus(tax).toFixed(2),
      quote: basket.quote
        ? hash(
            [basket.quote, rates?.discountBps ?? 0, rates?.taxBps ?? 0].join(
              ':',
            ),
          )
        : undefined,
    };
  }
  private async guardPending(
    tx: Tx,
    restaurantId: string,
    tableId: string,
    browser: string,
  ) {
    const scope = [restaurantId, tableId, browser].join(':');
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${scope},0))`;
    if (
      await tx.pendingOrderRequest.findFirst({
        where: {
          restaurantId,
          tableId,
          browser,
          status: 'PENDING',
          expiresAt: { gt: new Date() },
        },
      })
    )
      throw new ConflictException(
        'This device already has a request waiting at this table.',
      );
  }
  async status(auth: string) {
    this.limit('read:' + credential(auth), 120);
    return this.db.$transaction(async (tx) => {
      const row = await this.own(tx, auth);
      const expired =
        row.expiresAt <= new Date() &&
        ['DRAFT', 'PENDING'].includes(row.status);
      const status = expired ? 'EXPIRED' : row.status;
      return {
        status,
        reference: row.reference,
        joining: row.joining,
        expiresAt: row.expiresAt,
        reason: row.reason,
        orderId: row.orderId,
        notes: row.notes,
        total: row.total.toFixed(2),
        basket:
          status === 'DRAFT'
            ? await this.price(tx, row.restaurantId, lines(row))
            : null,
      };
    });
  }
  async edit(auth: string, id?: string, input?: Quantity, byLine = false) {
    return this.db.$transaction(async (tx) => {
      const r = await this.own(tx, auth, true);
      if (r.status !== 'DRAFT' || r.expiresAt <= new Date())
        throw new ConflictException();
      let items = lines(r);
      if (!input)
        items = items.filter(
          (l) => id && (byLine ? l.lineId : l.menuItemId) !== id,
        );
      else {
        const dish = await tx.menuItem.findFirst({
          where: { restaurantId: r.restaurantId, id, available: true },
        });
        if (!dish) throw new ConflictException();
        const variant = variantKey(dish, input.size, input.extras);
        if (!priceChoice(dish, variant).valid) throw new ConflictException();
        if (input.replaceLineId) {
          const old = items.find(
            (l) => l.lineId === input.replaceLineId && l.menuItemId === dish.id,
          );
          if (
            old?.quantity !== input.quantity ||
            (await this.price(tx, r.restaurantId, items)).quote !== input.quote
          )
            throw new ConflictException();
          items = items.filter((l) => l !== old);
        }
        const match = items.find(
          (l) => l.menuItemId === dish.id && l.variant === variant,
        );
        if (match)
          match.quantity =
            input.quantity + (input.replaceLineId ? match.quantity : 0);
        else
          items.push({
            menuItemId: dish.id,
            quantity: input.quantity,
            variant,
            lineId: randomUUID(),
          });
        if (items.length > 50 || (match && match.quantity > 99))
          throw new BadRequestException();
      }
      const basket = await this.price(tx, r.restaurantId, items);
      await tx.pendingOrderRequest.update({
        where: key(r.restaurantId, r.id),
        data: { items: json(items) },
      });
      return basket;
    });
  }
  async submit(auth: string, body: Submit, ip: string) {
    this.limit('submit:' + ip, 300);
    let created = false;
    const r = await this.db.$transaction(async (tx) => {
      const row = await this.own(tx, auth, true);
      if (row.status !== 'DRAFT') {
        if (
          row.requestId === body.requestId &&
          row.quote === body.quote &&
          row.notes === (body.notes ?? null)
        )
          return row;
        throw new ConflictException();
      }
      if (row.expiresAt <= new Date()) throw new ConflictException();
      await this.guardPending(tx, row.restaurantId, row.tableId, row.browser);
      created = true;
      const basket = await this.price(tx, row.restaurantId, lines(row));
      if (
        !basket.items.length ||
        basket.items.some((l) => !l.available) ||
        basket.quote !== body.quote
      )
        throw new ConflictException('Review the updated menu');
      const now = new Date();
      return tx.pendingOrderRequest.update({
        where: key(row.restaurantId, row.id),
        data: {
          ...body,
          items: json(basket.items),
          total: basket.estimatedTotal,
          status: 'PENDING',
          submittedAt: now,
          expiresAt: new Date(
            now.getTime() + row.table.restaurant.approvalMinutes * 60000,
          ),
        },
      });
    });
    if (created) this.emit(r);
    return { id: r.id, reference: r.reference };
  }

  async list(a: Principal) {
    const restaurantId = a.restaurantId,
      owner = a.roles.includes('RESTAURANT_OWNER');
    const select = {
      id: true,
      reference: true,
      joining: true,
      items: true,
      notes: true,
      total: true,
      status: true,
      expiresAt: true,
      submittedAt: true,
      reason: true,
      table: { select: { name: true } },
    } as const;
    const now = new Date();
    const pending = await this.db.pendingOrderRequest.findMany({
      where: { restaurantId, status: 'PENDING', expiresAt: { gt: now } },
      select,
      orderBy: { submittedAt: 'asc' },
    });
    if (!owner) return { pending };
    const history = await this.db.pendingOrderRequest.findMany({
      where: { restaurantId, status: { in: ['REJECTED', 'EXPIRED'] } },
      select,
      orderBy: { submittedAt: 'desc' },
      take: 50,
    });
    const activity = await this.db.pendingOrderRequest.groupBy({
      by: ['browser'],
      where: {
        restaurantId,
        submittedAt: { gt: new Date(Date.now() - 600000) },
        status: { in: ['PENDING', 'REJECTED', 'EXPIRED'] },
      },
      _count: true,
    });
    const { approvalMinutes } = await this.db.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { approvalMinutes: true },
    });
    return {
      pending,
      history,
      minutes: approvalMinutes,
      repeated: activity.filter((r) => r._count >= 3).length,
    };
  }
  async review(a: Principal, id: string, accept: boolean) {
    const { restaurantId } = a,
      where = key(restaurantId, id);
    const result = await this.db.$transaction(async (tx) => {
      const target = await tx.pendingOrderRequest.findUniqueOrThrow({
        where,
        select: { tableId: true },
      });
      const tableId = target.tableId;
      await tx.$queryRaw`SELECT id FROM "RestaurantTable" WHERE "restaurantId"=${restaurantId}::uuid AND id=${tableId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "PendingOrderRequest" WHERE "restaurantId"=${restaurantId}::uuid AND id=${id}::uuid FOR UPDATE`;
      const row = await tx.pendingOrderRequest.findUniqueOrThrow({
        where,
        include: {
          table: {
            select: {
              qrCode: true,
              name: true,
              enabled: true,
              restaurant: { select: { enabled: true } },
            },
          },
        },
      });
      if (row.status !== 'PENDING') throw new ConflictException();
      const reviewedAt = new Date(),
        reviewerId = a.id;
      await tx.auditLog.create({
        data: {
          restaurantId,
          actorId: a.id,
          resourceId: id,
          action: accept ? 'FIRST_VERIFICATION_ATTEMPT' : 'FIRST_REJECTED',
        },
      });
      const reject = (reason: string, expired = false) =>
        tx.pendingOrderRequest.update({
          where,
          data: {
            reviewedAt,
            reviewerId,
            status: expired ? 'EXPIRED' : 'REJECTED',
            reason,
          },
        });
      if (row.expiresAt <= reviewedAt) return reject('Request expired', true);
      if (!accept) return reject('Staff could not verify your visit.');
      if (
        !row.table.enabled ||
        !row.table.restaurant.enabled ||
        hash(row.table.qrCode) !== row.qrDigest
      )
        return reject('Table changed. Scan again.');
      let sessionId = row.sessionId,
        orderId: string | undefined;
      if (row.joining && sessionId) {
        await this.tables.lock(tx, restaurantId, sessionId);
        const live = await tx.tableSession.findFirst({
          where: {
            restaurantId,
            id: sessionId,
            tableId,
            closedAt: null,
            expiresAt: { gt: new Date() },
            bill: null,
          },
        });
        if (!live) return reject('This visit has ended.');
      } else {
        const occupied = await tx.tableSession.findFirst({
          where: {
            restaurantId,
            tableId,
            OR: [
              { createdAt: { gte: row.createdAt } },
              {
                closedAt: null,
                OR: [{ unsettled: true }, { expiresAt: { gt: reviewedAt } }],
              },
            ],
          },
        });
        if (occupied)
          return reject('Table changed. Scan again to request to join.');
        const basket = await this.price(tx, restaurantId, lines(row));
        if (
          basket.quote !== row.quote ||
          !basket.items.length ||
          basket.items.some((i) => !i.available)
        )
          return reject(
            'Menu prices or availability changed. Review the menu and retry.',
          );
        if (row.expiresAt <= new Date()) return reject('Request expired', true);
        sessionId = (await this.tables.seat(tx, restaurantId, tableId))
          .sessionId;
        const order = await tx.order.create({
          data: {
            restaurantId,
            sessionId,
            number: randomBytes(5).toString('hex').toUpperCase(),
            tableName: row.table.name,
            requestId: row.requestId!,
            quote: row.quote!,
            notes: row.notes,
            status: 'CONFIRMED',
            total: basket.subtotal,
            items: {
              create: basket.items.map(
                ({
                  menuItemId,
                  name,
                  variant,
                  quantity,
                  unitPrice,
                  lineTotal,
                }) => ({
                  menuItemId,
                  name,
                  variant,
                  quantity,
                  unitPrice,
                  lineTotal,
                }),
              ),
            },
          },
          select: { id: true, items: { select: { id: true } } },
        });
        orderId = order.id;
        await tx.tableSession.update({
          where: key(restaurantId, sessionId),
          data: { unsettled: true },
        });
        await tx.kitchenTicket.create({
          data: {
            restaurantId,
            orderId,
            items: { create: order.items.map((i) => ({ orderItemId: i.id })) },
          },
        });
        await tx.notification.create({
          data: {
            restaurantId,
            sessionId,
            resourceId: orderId,
            kind: 'ORDER_CONFIRMED',
          },
        });
      }
      if (row.expiresAt <= new Date())
        throw new ConflictException('Request expired');
      await tx.auditLog.create({
        data: {
          restaurantId,
          actorId: a.id,
          resourceId: orderId ?? id,
          action: row.joining ? 'JOIN_APPROVED' : 'FIRST_ORDER_CONFIRMED',
        },
      });
      return tx.pendingOrderRequest.update({
        where,
        data: {
          reviewerId,
          reviewedAt,
          sessionId,
          orderId,
          status: 'APPROVED',
        },
      });
    });
    this.emit(result);
    if (result.status === 'APPROVED')
      this.events.emit('operations.changed', {
        restaurantId,
        sessionId: result.sessionId,
      });
    if (accept && result.status !== 'APPROVED')
      throw new ConflictException(result.reason ?? 'Request expired');
    return { id, status: result.status };
  }
}
@Controller()
export class VerificationController {
  constructor(
    private service: Verification,
    private db: Database,
  ) {}
  @Public()
  @Post('dining/drafts')
  @Header('Cache-Control', 'no-store')
  open(@Body() input: Open, @Ip() ip: string) {
    return this.service.open(input, ip);
  }
  @Public()
  @Get('dining/drafts')
  @Header('Cache-Control', 'no-store')
  status(@Headers('authorization') auth: string) {
    return this.service.status(auth);
  }
  @Public()
  @Put('dining/drafts/cart/items/:id')
  edit(
    @Headers('authorization') auth: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: Quantity,
  ) {
    return this.service.edit(auth, id, input);
  }
  @Public()
  @Delete('dining/drafts/cart/lines/:id')
  line(
    @Headers('authorization') auth: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.edit(auth, id, undefined, true);
  }
  @Public()
  @Delete('dining/drafts/cart/items/:id')
  remove(
    @Headers('authorization') auth: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.edit(auth, id);
  }
  @Public()
  @Delete('dining/drafts/cart')
  clear(@Headers('authorization') auth: string) {
    return this.service.edit(auth);
  }
  @Public()
  @Post('dining/drafts/submit')
  send(
    @Headers('authorization') auth: string,
    @Body() input: Submit,
    @Ip() ip: string,
  ) {
    return this.service.submit(auth, input, ip);
  }
  @floor()
  @Get('first-orders')
  list(@CurrentUser() actor: Principal) {
    return this.service.list(actor);
  }
  @floor()
  @Post('first-orders/:id/approve')
  approve(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Confirm,
  ) {
    return this.service.review(actor, id, body.present);
  }
  @floor()
  @Post('first-orders/:id/reject')
  reject(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.review(actor, id, false);
  }
  @Roles('RESTAURANT_OWNER')
  @Patch('first-orders/settings')
  settings(@CurrentTenant() id: string, @Body() input: Settings) {
    return this.db.$transaction((tx) =>
      tx.restaurant.update({
        where: { id },
        data: { approvalMinutes: input.minutes },
        select: { id: true },
      }),
    );
  }
}

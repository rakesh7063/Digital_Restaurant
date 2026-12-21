import { JwtService } from '@nestjs/jwt';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { Injectable, Inject, UnauthorizedException } from '@nestjs/common';
import { randomBytes, createHash } from 'node:crypto';
import QRCode from 'qrcode';
import { Page, paginate, requireChanges } from '../../common/input';
import { TableRepository } from './repository';
import { CreateTable, UpdateTable } from './dto';

const randomCode = () => randomBytes(32).toString('base64url');
const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const lifetimeMs = 60 * 60 * 1000;
type TableRow = Awaited<ReturnType<TableRepository['get']>>;
function view(row: TableRow) {
  const { id, name, capacity, enabled, sessions } = row;
  return {
    id,
    name,
    capacity,
    enabled,
    status: !enabled ? 'DISABLED' : sessions.length ? 'OCCUPIED' : 'AVAILABLE',
    session: sessions[0] ?? null,
  };
}
function sessionView(row: Awaited<ReturnType<TableRepository['start']>>) {
  return {
    sessionId: row.id,
    expiresAt: row.expiresAt,
    tableId: row.table.id,
    restaurantId: row.table.restaurantId,
    tableName: row.table.name,
    restaurantName: row.table.restaurant.name,
  };
}
export type DiningContext = ReturnType<typeof sessionView>;
@Injectable()
export class TableService {
  constructor(
    private jwt: JwtService,
    private repo: TableRepository,
    private events: EventEmitter2,
    @Inject('TABLE_BASE_URL') private base: string,
  ) {}
  async list(tenant: string, page: Page) {
    return paginate((await this.repo.list(tenant, page)).map(view), page);
  }
  async get(tenant: string, id: string) {
    return view(await this.repo.get(tenant, id));
  }
  async create(tenant: string, body: CreateTable) {
    return view(await this.repo.create(tenant, body, randomCode()));
  }
  async edit(tenant: string, id: string, body: UpdateTable) {
    requireChanges(body);
    return view(await this.repo.edit(tenant, id, body));
  }
  remove(tenant: string, id: string) {
    return this.repo.remove(tenant, id);
  }
  async rotate(tenant: string, id: string) {
    return view(await this.repo.edit(tenant, id, {}, randomCode()));
  }
  async qr(tenant: string, id: string) {
    const { qrCode } = await this.repo.qr(tenant, id);
    const url = new URL('/api/v1/dining/scan', this.base);
    url.hash = qrCode;
    return {
      url: url.href,
      png: await QRCode.toBuffer(url.href, {
        width: 512,
        margin: 4,
        errorCorrectionLevel: 'M',
      }),
    };
  }
  async qrContext(code: string, slug?: string) {
    const table = await this.repo.preview(code, slug);
    return {
      ...(table.restaurant.address
        ? { address: table.restaurant.address }
        : {}),
      ...(table.restaurant.logoUrl
        ? { logoUrl: table.restaurant.logoUrl }
        : {}),
      waterPrice: table.restaurant.settings?.waterPrice.toFixed(2) ?? '0.00',
      restaurantId: table.restaurantId,
      restaurantName: table.restaurant.name,
      tableName: table.name,
      available: table.sessions.length === 0,
    };
  }
  lock(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    id: string,
    customer = false,
  ) {
    return this.repo.lock(tx, restaurantId, id, customer);
  }
  withSession<T>(
    context: DiningContext,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return this.repo.withSession(context.restaurantId, context.sessionId, work);
  }
  async preview(code: string, slug?: string) {
    const table = await this.repo.preview(code, slug);
    return {
      restaurantName: table.restaurant.name,
      tableName: table.name,
      capacity: table.capacity,
      available: table.sessions.length === 0,
    };
  }
  async seat(tx: Prisma.TransactionClient, tenant: string, id: string) {
    return sessionView(
      await this.repo.seat(tx, tenant, id, digest(randomCode()), lifetimeMs),
    );
  }
  async start(code: string, slug?: string) {
    const token = randomCode();
    const session = await this.repo.start(
      code,
      digest(token),
      lifetimeMs,
      slug,
    );
    const feedbackToken = this.jwt.sign(
      { tenant: session.table.restaurantId, sub: session.id },
      { audience: 'paid-feedback', issuer: 'restaurant-api', expiresIn: '25h' },
    );
    return {
      ...sessionView(session),
      token,
      feedbackToken,
      tokenType: 'Bearer',
    };
  }
  async resolve(token: string): Promise<DiningContext> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new UnauthorizedException();
    const row = await this.repo.resolve(digest(token));
    if (!row) throw new UnauthorizedException();
    return sessionView(row);
  }
  async close(tenant: string, sessionId: string, paidOnly = false) {
    await this.repo.close(tenant, sessionId, paidOnly);
    this.events.emit('operations.changed', { restaurantId: tenant, sessionId });
  }
}

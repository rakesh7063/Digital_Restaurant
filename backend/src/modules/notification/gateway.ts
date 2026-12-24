import { Database } from '../../database/database.module';
import { createHash } from 'node:crypto';
import {
  WebSocketGateway,
  OnGatewayInit,
  WebSocketServer,
} from '@nestjs/websockets';
import { Namespace, Socket } from 'socket.io';
import { OnEvent } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { JwtStrategy } from '../auth';
import { TableService } from '../table';

@WebSocketGateway({ namespace: '/updates', maxHttpBufferSize: 8192 })
export class Updates implements OnGatewayInit {
  @WebSocketServer() server!: Namespace;
  constructor(
    private db: Database,
    private jwt: JwtService,
    private staff: JwtStrategy,
    private tables: TableService,
  ) {}
  private async authorizedRoom(socket: Socket) {
    const { staffToken, diningToken, requestToken } = socket.handshake.auth;
    if (typeof requestToken === 'string') {
      if (!/^[a-zA-Z0-9_-]{43}$/.test(requestToken)) throw new Error();
      const r = await this.db.pendingOrderRequest.findUniqueOrThrow({
        where: {
          digest: createHash('sha256').update(requestToken).digest('hex'),
          table: { enabled: true, restaurant: { enabled: true } },
        },
        select: { restaurantId: true, id: true },
      });
      socket.data.tenant = r.restaurantId;
      return 'first:' + r.id;
    }
    if (typeof diningToken === 'string') {
      const session = await this.tables.resolve(diningToken);
      socket.data.tenant = session.restaurantId;
      return 'guest:' + session.sessionId;
    }
    if (typeof staffToken !== 'string') throw new Error();
    const claims = await this.jwt.verifyAsync(staffToken, {
      issuer: 'restaurant-api',
      audience: 'staff',
      algorithms: ['HS256'],
    });
    const user = await this.staff.validate(claims);
    if (user.roles.includes('SUPER_ADMIN')) throw new Error();
    socket.data.floor = user.roles.some((r) =>
      ['WAITER', 'MANAGER', 'RESTAURANT_OWNER'].includes(r),
    );
    socket.data.owner = user.roles.includes('RESTAURANT_OWNER');
    socket.data.account = 'account:' + user.restaurantId + ':' + user.id;
    socket.data.tenant = user.restaurantId;
    return 'staff:' + user.restaurantId;
  }
  afterInit(server: Namespace) {
    server.use(async (socket, next) => {
      try {
        const room = await this.authorizedRoom(socket);
        socket.data.room = room;
        next();
      } catch {
        next(new Error('Unauthorized'));
      }
    });
  }
  handleConnection(socket: Socket) {
    if (socket.data.account) void socket.join(socket.data.account);
    void socket.join([socket.data.room, 'tenant:' + socket.data.tenant]);
  }
  @OnEvent('auth.passwordChanged')
  disconnectAccount({
    restaurantId,
    id,
  }: {
    restaurantId: string;
    id: string;
  }) {
    this.server
      ?.in('account:' + restaurantId + ':' + id)
      .disconnectSockets(true);
  }
  @OnEvent('platform.suspended')
  disconnectTenant(id: string) {
    this.server?.in('tenant:' + id).disconnectSockets(true);
  }
  @OnEvent('feedback.complaint')
  async complaint(tenant: string) {
    const room = 'staff:' + tenant;
    for (const id of this.server.adapter.rooms.get(room) ?? []) {
      const socket = this.server.sockets.get(id);
      if (!socket?.data.owner) continue;
      try {
        if ((await this.authorizedRoom(socket)) === room && socket.data.owner)
          socket.emit('complaint');
      } catch {
        socket.disconnect();
      }
    }
  }
  @OnEvent('first.changed')
  async first(e: { restaurantId: string; id: string; status: string }) {
    this.server?.to('first:' + e.id).emit('changed');
    const room = 'staff:' + e.restaurantId;
    for (const id of this.server?.adapter.rooms.get(room) ?? []) {
      const socket = this.server.sockets.get(id);
      if (!socket) continue;
      try {
        if ((await this.authorizedRoom(socket)) === room && socket.data.floor)
          socket.emit('changed');
      } catch {
        socket.disconnect();
      }
    }
  }
  @OnEvent('operations.changed')
  async push(event: { restaurantId: string; sessionId: string }) {
    const rooms = ['staff:' + event.restaurantId, 'guest:' + event.sessionId];
    for (const room of rooms) {
      const ids = this.server.adapter.rooms.get(room);
      if (!ids) continue;
      await Promise.all(
        [...ids].map(async (id) => {
          const socket = this.server.sockets.get(id);
          if (!socket) return;
          try {
            if ((await this.authorizedRoom(socket)) === room)
              socket.emit('changed');
            else socket.disconnect();
          } catch {
            socket.disconnect();
          }
        }),
      );
    }
  }
}

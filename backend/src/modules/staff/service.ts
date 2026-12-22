import { randomBytes } from 'node:crypto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Principal, Recovery } from '../auth';
import { Contact } from './dto';
const owns = (a: Principal) => a.roles.includes('RESTAURANT_OWNER');
import { Injectable, ForbiddenException } from '@nestjs/common';
import { StaffAccounts } from '../auth';
import { Page, paginate, requireChanges } from '../../common/input';
import { StaffRepository } from './repository';
import { NewStaff, EditStaff } from './dto';

function view(row: Awaited<ReturnType<StaffRepository['get']>>) {
  const { id, email, active, roles } = row.user;
  return {
    id,
    email,
    mobile: row.user.mobile,
    joinedAt: row.user.createdAt,
    active,
    displayName: row.displayName,
    roles: roles.map((r) => r.role.name),
  };
}
@Injectable()
export class StaffService {
  constructor(
    private recovery: Recovery,
    private events: EventEmitter2,
    private repo: StaffRepository,
    private accounts: StaffAccounts,
  ) {}

  mine(a: Principal) {
    return this.repo.transaction(async (tx) => {
      const u = await tx.user.findUniqueOrThrow({
        where: { restaurantId_id: { restaurantId: a.restaurantId, id: a.id } },
        select: {
          email: true,
          mobile: true,
          fullName: true,
          profile: { select: { displayName: true } },
        },
      });
      return {
        email: u.email,
        mobile: u.mobile,
        fullName: u.fullName ?? u.profile?.displayName ?? null,
      };
    });
  }
  contact(a: Principal, input: Contact) {
    return this.repo.transaction(async (tx) => {
      await tx.user.update({
        where: { restaurantId_id: { restaurantId: a.restaurantId, id: a.id } },
        data: { mobile: input.mobile, fullName: input.fullName },
      });
      await tx.auditLog.create({
        data: {
          restaurantId: a.restaurantId,
          actorId: a.id,
          resourceId: a.id,
          action: 'OWNER_CONTACT_UPDATED',
        },
      });
      return { saved: true };
    });
  }
  async list(a: Principal, page: Page) {
    return paginate(
      (await this.repo.list(a.restaurantId, page, owns(a))).map(view),
      page,
    );
  }
  async get(a: Principal, id: string) {
    return view(await this.repo.get(a.restaurantId, id, owns(a)));
  }
  async create(a: Principal, input: NewStaff) {
    if (!owns(a) && input.role === 'MANAGER') throw new ForbiddenException();
    const tenant = a.restaurantId;
    const hash = await this.accounts.hashPassword(
      randomBytes(32).toString('hex'),
    );
    const person = await this.repo.transaction(async (tx) => {
      const user = await this.accounts.create(
        tx,
        tenant,
        input.email,
        hash,
        input.role,
        input.mobile,
      );
      await tx.auditLog.create({
        data: {
          restaurantId: tenant,
          actorId: a.id,
          resourceId: user.id,
          action: 'STAFF_CREATED',
        },
      });
      return view(
        await this.repo.create(tx, tenant, user.id, input.displayName),
      );
    });
    return {
      ...person,
      invitationSent: await this.recovery.send(input.email, 'staff'),
    };
  }
  async edit(a: Principal, id: string, input: EditStaff) {
    if (a.id === id || (!owns(a) && input.role === 'MANAGER'))
      throw new ForbiddenException();
    requireChanges(input);
    const tenant = a.restaurantId;
    const result = await this.repo.transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE "restaurantId"=${tenant}::uuid AND id=${id}::uuid FOR UPDATE`;
      await this.repo.get(tenant, id, owns(a), tx);
      await this.accounts.update(tx, tenant, id, input, owns(a));
      if (input.displayName !== undefined)
        await this.repo.rename(tx, tenant, id, input.displayName);
      await tx.auditLog.create({
        data: {
          restaurantId: tenant,
          actorId: a.id,
          resourceId: id,
          action:
            input.active === false ? 'STAFF_DEACTIVATED' : 'STAFF_UPDATED',
        },
      });
      return view(await this.repo.get(tenant, id, owns(a), tx));
    });
    if (input.active === false || input.role)
      this.events.emit('auth.passwordChanged', { restaurantId: tenant, id });
    return result;
  }
}

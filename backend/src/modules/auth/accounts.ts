import { Injectable, Module, NotFoundException } from '@nestjs/common';
import { Prisma, RoleName } from '@prisma/client';
import { hash } from 'argon2';

export const staffRoles = [
  'MANAGER',
  'WAITER',
  'CASHIER',
  'KITCHEN_STAFF',
] as const;
type StaffRole = (typeof staffRoles)[number];
export const staffIdentity = {
  id: true,
  email: true,
  mobile: true,
  createdAt: true,
  active: true,
  roles: { select: { role: { select: { name: true } } } },
};

@Injectable()
export class StaffAccounts {
  hashPassword(password: string) {
    return hash(password);
  }
  async create(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    email: string,
    passwordHash: string,
    role: StaffRole,
    mobile: string,
  ) {
    return tx.user.create({
      data: {
        restaurantId,
        email: email.toLowerCase(),
        mobile,
        passwordHash,
        roles: { create: { role: { connect: { name: role } } } },
      },
      select: { id: true },
    });
  }
  async update(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    id: string,
    changes: { active?: boolean; role?: StaffRole; mobile?: string },
    ownerAccess: boolean,
  ) {
    const { active, role, mobile } = changes;
    const permitted: RoleName[] = staffRoles.filter(
      (r) => ownerAccess || r !== 'MANAGER',
    );
    // Restrict the write itself so owner and platform accounts remain protected.
    const result = await tx.user.updateMany({
      where: {
        restaurantId,
        id,
        roles: { some: {}, every: { role: { name: { in: permitted } } } },
      },
      data: {
        active,
        mobile,
        updatedAt: new Date(),
        ...(active === false
          ? { resetDigest: null, resetExpiresAt: null }
          : {}),
      },
    });
    if (result.count !== 1) throw new NotFoundException();
    const owner = { restaurantId, userId: id };
    if (role) {
      const target = await tx.role.findUniqueOrThrow({ where: { name: role } });
      await tx.userRole.deleteMany({ where: owner });
      await tx.userRole.create({ data: { ...owner, roleId: target.id } });
    }
    if (active === false) {
      await tx.refreshToken.updateMany({
        where: { ...owner, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }
}
@Module({ providers: [StaffAccounts], exports: [StaffAccounts] })
export class AccountsModule {}

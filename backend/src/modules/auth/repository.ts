import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Database } from '../../database/database.module';

const roles = { select: { role: { select: { name: true } } } };
const eligible = {
  active: true,
  restaurant: { enabled: true },
  roles: { some: { role: { name: { not: 'CUSTOMER' as const } } } },
};
const identity = { id: true, restaurantId: true, email: true, roles };
@Injectable()
export class AuthRepository {
  constructor(private db: Database) {}
  // Login and refresh resolve identity using a unique credential before a tenant exists.
  credentials(email: string) {
    return this.db.user.findUnique({
      where: { email, ...eligible },
      select: { id: true, restaurantId: true, passwordHash: true },
    });
  }
  async setReset(email: string, digest: string, expires: Date) {
    const user = await this.db.user.findUnique({
      where: { email, ...eligible },
      select: { id: true, restaurantId: true, passwordHash: true },
    });
    if (!user) return false;
    return this.db.$transaction(async (tx) => {
      const saved = await tx.user.updateMany({
        where: { ...user, ...eligible },
        data: { resetDigest: digest, resetExpiresAt: expires },
      });
      return saved.count === 1;
    });
  }
  // Resolve the unguessable credential first, then scope every write to its tenant and user.
  recovery(digest: string) {
    return this.db.user.findUnique({
      where: {
        resetDigest: digest,
        resetExpiresAt: { gt: new Date() },
        ...eligible,
      },
      select: { id: true, restaurantId: true, passwordHash: true },
    });
  }
  async replacePassword(
    user: { id: string; restaurantId: string; passwordHash: string },
    digest: string,
    passwordHash: string,
  ) {
    return this.db.$transaction(async (tx) => {
      const now = new Date();
      const changed = await tx.user.updateMany({
        where: {
          ...user,
          ...eligible,
          resetDigest: digest,
          resetExpiresAt: { gt: now },
        },
        data: { passwordHash, resetDigest: null, resetExpiresAt: null },
      });
      if (!changed.count) return false;
      await tx.refreshToken.updateMany({
        where: {
          restaurantId: user.restaurantId,
          userId: user.id,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
      return true;
    });
  }
  create(
    restaurantId: string,
    userId: string,
    verifiedHash: string,
    digest: string,
    expiresAt: Date,
  ) {
    return this.db.$transaction(async (tx) => {
      const allowed = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "Restaurant" WHERE id=${restaurantId}::uuid AND enabled FOR SHARE`;
      if (!allowed.length)
        throw new UnauthorizedException('Invalid credentials');
      // Serialize issuance with password resets and deactivation after Argon2 verification.
      const matches = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "User"
 WHERE id = ${userId}::uuid AND "restaurantId" = ${restaurantId}::uuid
 AND active AND "passwordHash" = ${verifiedHash} FOR UPDATE`;
      if (matches.length !== 1)
        throw new UnauthorizedException('Invalid credentials');
      return tx.refreshToken.create({
        data: { restaurantId, userId, digest, expiresAt },
      });
    });
  }
  activeSession(restaurantId: string, userId: string, id: string) {
    return this.db.refreshToken.findFirst({
      where: {
        restaurantId,
        userId,
        id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: eligible,
      },
      select: { user: { select: { roles } } },
    });
  }
  rotate(oldDigest: string, digest: string) {
    return this.db.$transaction(async (tx) => {
      const session = await tx.refreshToken.findUnique({
        where: { digest: oldDigest },
        select: { id: true, restaurantId: true, userId: true, expiresAt: true },
      });
      if (!session) throw new UnauthorizedException();
      const { id, userId, restaurantId } = session;
      // Compare-and-swap under the row lock. A concurrent replay updates zero rows.
      const result = await tx.refreshToken.updateMany({
        where: {
          id,
          userId,
          restaurantId,
          digest: oldDigest,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          user: eligible,
        },
        data: { digest },
      });
      if (result.count !== 1) throw new UnauthorizedException();
      return session;
    });
  }
  async revoke(restaurantId: string, userId: string, id: string) {
    await this.db.refreshToken.updateMany({
      where: { restaurantId, userId, id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  profile(restaurantId: string, id: string) {
    if (!restaurantId || !id) throw new UnauthorizedException();
    return this.db.user.findUnique({
      where: { restaurantId_id: { restaurantId, id }, ...eligible },
      select: identity,
    });
  }
}

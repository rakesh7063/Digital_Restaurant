import {
  BadRequestException,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard, PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { RoleName } from '@prisma/client';
import { z } from 'zod';
import { Environment } from '../../config/env';
import { AuthRepository } from './repository';

export const PlatformSafe = () => SetMetadata('auth.platformSafe', true);
export const Public = () => SetMetadata('auth.public', true);
export const Roles = (...roles: RoleName[]) => SetMetadata('auth.roles', roles);
export interface Principal {
  id: string;
  restaurantId: string;
  sessionId: string;
  roles: RoleName[];
}
function principal(ctx: ExecutionContext): Principal {
  const user = ctx.switchToHttp().getRequest().user;
  if (!user?.restaurantId) throw new UnauthorizedException();
  return user;
}
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => principal(ctx),
);
export const CurrentTenant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => principal(ctx).restaurantId,
);

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }
  canActivate(ctx: ExecutionContext) {
    if (
      this.reflector.getAllAndOverride('auth.public', [
        ctx.getHandler(),
        ctx.getClass(),
      ])
    )
      return true;
    return super.canActivate(ctx);
  }
}
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(ctx: ExecutionContext) {
    if (
      this.reflector.getAllAndOverride('auth.public', [
        ctx.getHandler(),
        ctx.getClass(),
      ])
    )
      return true;
    const user = principal(ctx);
    const req = ctx.switchToHttp().getRequest();
    if (
      req.body?.restaurantId !== undefined ||
      req.body?.tenantId !== undefined
    )
      throw new BadRequestException('Tenant identity comes from the session');
    return [
      req.params?.restaurantId,
      req.params?.tenantId,
      req.query?.restaurantId,
      req.query?.tenantId,
      req.headers['x-tenant-id'],
      req.headers['x-restaurant-id'],
    ].every((id) => id === undefined || id === user.restaurantId);
  }
}
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(ctx: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<RoleName[]>('auth.roles', [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    const actor = ctx.switchToHttp().getRequest().user as Principal | undefined;
    if (
      actor?.roles.includes('SUPER_ADMIN') &&
      !roles?.includes('SUPER_ADMIN') &&
      !this.reflector.get('auth.platformSafe', ctx.getHandler())
    )
      return false;
    return !roles || roles.some((role) => principal(ctx).roles.includes(role));
  }
}
const claims = z.object({
  sub: z.uuid(),
  sid: z.uuid(),
  tid: z.uuid(),
  exp: z.number().int(),
});
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @Inject('AUTH_ENV') env: Environment,
    private repo: AuthRepository,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: env.JWT_ACCESS_SECRET,
      algorithms: ['HS256'],
      issuer: 'restaurant-api',
      audience: 'staff',
    });
  }
  async validate(payload: unknown): Promise<Principal> {
    const result = claims.safeParse(payload);
    if (!result.success) throw new UnauthorizedException();
    const { sub, sid, tid } = result.data;
    const session = await this.repo.activeSession(tid, sub, sid);
    if (!session) throw new UnauthorizedException();
    return {
      id: sub,
      restaurantId: tid,
      sessionId: sid,
      roles: session.user.roles.map((r) => r.role.name),
    };
  }
}

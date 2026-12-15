import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Public } from '../auth';
import { TableService, DiningContext } from './service';

@Injectable()
export class DiningGuard implements CanActivate {
  constructor(private service: TableService) {}
  async canActivate(ctx: ExecutionContext) {
    const request = ctx.switchToHttp().getRequest();
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(
      request.headers.authorization ?? '',
    );
    if (!match) throw new UnauthorizedException();
    request.dining = await this.service.resolve(match[1]);
    return true;
  }
}
export const RequiresDining = () =>
  applyDecorators(Public(), ApiBearerAuth(), UseGuards(DiningGuard));
export const CurrentDining = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): DiningContext => {
    const value = ctx.switchToHttp().getRequest().dining;
    if (!value?.restaurantId || !value.tableId || !value.sessionId)
      throw new UnauthorizedException();
    return value;
  },
);

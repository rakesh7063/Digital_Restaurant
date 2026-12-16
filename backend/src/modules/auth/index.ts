import { Recovery } from './recovery';
export { Recovery };
import { DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ThrottlerModule } from '@nestjs/throttler';
import { Environment } from '../../config/env';
import { DatabaseModule } from '../../database/database.module';
import { AuthRepository } from './repository';
import { AuthService } from './service';
import { AuthController } from './controller';
import { JwtStrategy, JwtAuthGuard, TenantGuard, RolesGuard } from './access';
export { JwtStrategy } from './access';
export {
  CurrentTenant,
  CurrentUser,
  Principal,
  Public,
  Roles,
  PlatformSafe,
} from './access';

@Module({})
export class AuthModule {
  static register(env: Environment): DynamicModule {
    return {
      module: AuthModule,
      global: true,
      exports: [JwtStrategy, JwtModule, Recovery],
      imports: [
        DatabaseModule,
        PassportModule,
        JwtModule.register({ secret: env.JWT_ACCESS_SECRET }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 30 }]),
      ],
      controllers: [AuthController],
      providers: [
        { provide: 'AUTH_ENV', useValue: env },
        AuthRepository,
        AuthService,
        Recovery,
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: TenantGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    };
  }
}
export {
  AccountsModule,
  StaffAccounts,
  staffRoles,
  staffIdentity,
} from './accounts';

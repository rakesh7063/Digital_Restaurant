import { Recovery } from './recovery';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { IsEmail, IsString, Length, Matches, MaxLength } from 'class-validator';
import { AuthService } from './service';
import {
  CurrentUser,
  CurrentTenant,
  Principal,
  Roles,
  Public,
  PlatformSafe,
} from './access';

class EmailDto {
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
}
class LoginDto extends EmailDto {
  @ApiProperty({ format: 'password' })
  @IsString()
  @Length(1, 256)
  password!: string;
}
class NewPassword {
  @ApiProperty() @Matches(/^[A-Za-z0-9_-]{43}$/) token!: string;
  @ApiProperty({ format: 'password' })
  @IsString()
  @Length(12, 256)
  @Matches(/\S/)
  password!: string;
}
class RefreshDto {
  @ApiProperty() @Matches(/^[A-Za-z0-9_-]{43}$/) refreshToken!: string;
}

@ApiTags('Staff authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private auth: AuthService,
    private recovery: Recovery,
  ) {}
  @Public()
  @Post('forgot-password')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  forgot(@Body() input: EmailDto) {
    return this.recovery.request(input.email);
  }
  @Public()
  @Post('reset-password')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  reset(@Body() input: NewPassword) {
    return this.recovery.consume(input.token, input.password);
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  login(@Body() body: LoginDto) {
    return this.auth.login(body.email, body.password);
  }
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  refresh(@Body() body: RefreshDto) {
    return this.auth.refresh(body.refreshToken);
  }
  @ApiBearerAuth()
  @PlatformSafe()
  @Post('logout')
  @HttpCode(204)
  logout(@CurrentTenant() tenant: string, @CurrentUser() user: Principal) {
    return this.auth.logout(tenant, user.id, user.sessionId);
  }
  @ApiBearerAuth()
  @PlatformSafe()
  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@CurrentTenant() tenant: string, @CurrentUser() user: Principal) {
    return this.auth.profile(tenant, user.id);
  }
  @ApiBearerAuth()
  @Roles('RESTAURANT_OWNER', 'MANAGER')
  @Get('users/:id')
  @Header('Cache-Control', 'no-store')
  profile(
    @CurrentTenant() tenant: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.auth.profile(tenant, id);
  }
}

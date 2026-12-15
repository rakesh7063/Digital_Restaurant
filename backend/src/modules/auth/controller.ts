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
import { CurrentUser, CurrentTenant, Principal, Roles, Public } from './access';

class LoginDto {
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty({ format: 'password' })
  @IsString()
  @Length(1, 256)
  password!: string;
}
class RefreshDto {
  @ApiProperty() @Matches(/^[A-Za-z0-9_-]{43}$/) refreshToken!: string;
}

@ApiTags('Staff authentication')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}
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
  @Post('logout')
  @HttpCode(204)
  logout(@CurrentTenant() tenant: string, @CurrentUser() user: Principal) {
    return this.auth.logout(tenant, user.id, user.sessionId);
  }
  @ApiBearerAuth()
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

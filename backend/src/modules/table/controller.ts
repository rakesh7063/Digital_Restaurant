import { GoneException } from '@nestjs/common';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  Header,
  HttpCode,
  ParseUUIDPipe,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiProduces } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Roles, CurrentTenant, Public, CurrentUser, Principal } from '../auth';
import { Page } from '../../common/input';
import { TableService, DiningContext } from './service';
import { CreateTable, UpdateTable, Scan } from './dto';
import { CurrentDining, RequiresDining } from './dining';
import { scanPage, menuScript, menuStyle } from './scan';

const Manage = () => Roles('RESTAURANT_OWNER', 'MANAGER');
@ApiBearerAuth()
@ApiTags('Tables')
@Controller('tables')
export class TableController {
  constructor(private service: TableService) {}
  @Get() list(@CurrentTenant() tenant: string, @Query() page: Page) {
    return this.service.list(tenant, page);
  }
  @Get(':id') get(
    @CurrentTenant() tenant: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.get(tenant, id);
  }
  @Manage() @Post() create(
    @CurrentTenant() tenant: string,
    @Body() body: CreateTable,
  ) {
    return this.service.create(tenant, body);
  }
  @Manage() @Patch(':id') edit(
    @CurrentTenant() tenant: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateTable,
  ) {
    return this.service.edit(tenant, id, body);
  }
  @Manage() @Delete(':id') @HttpCode(204) remove(
    @CurrentTenant() tenant: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.remove(tenant, id);
  }
  @Manage()
  @Get(':id/qr')
  @Header('Cache-Control', 'no-store')
  async qr(
    @CurrentTenant() tenant: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { url, png } = await this.service.qr(tenant, id);
    return { url, image: 'data:image/png;base64,' + png.toString('base64') };
  }
  @Manage()
  @Get(':id/qr.png')
  @Header('Cache-Control', 'no-store')
  @ApiProduces('image/png')
  async image(
    @CurrentTenant() tenant: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { png } = await this.service.qr(tenant, id);
    return new StreamableFile(png, {
      type: 'image/png',
      disposition: 'attachment; filename="table-' + id + '.png"',
    });
  }
  @Manage()
  @Post(':id/qr/rotate')
  @HttpCode(200)
  rotate(
    @CurrentTenant() tenant: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.rotate(tenant, id);
  }
  @Roles('RESTAURANT_OWNER', 'MANAGER', 'WAITER', 'CASHIER')
  @Post('sessions/:sessionId/close')
  @HttpCode(204)
  close(
    @CurrentUser() actor: Principal,
    @CurrentTenant() tenant: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.service.close(
      tenant,
      sessionId,
      !actor.roles.some((r) =>
        ['RESTAURANT_OWNER', 'MANAGER', 'WAITER'].includes(r),
      ),
    );
  }
}

@ApiTags('Dining')
@Controller('dining')
export class DiningController {
  constructor(private service: TableService) {}
  @Public()
  @Get('scan')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Referrer-Policy', 'no-referrer')
  @Header(
    'Content-Security-Policy',
    "default-src 'none'; connect-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  )
  scan() {
    return scanPage;
  }
  @Public()
  @Get('menu.js')
  @Header('Content-Type', 'text/javascript; charset=utf-8')
  script() {
    return menuScript;
  }
  @Public()
  @Get('menu.css')
  @Header('Content-Type', 'text/css; charset=utf-8')
  styles() {
    return menuStyle;
  }
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('preview')
  @HttpCode(200)
  preview(@Body() body: Scan) {
    return this.service.preview(body.code, body.slug);
  }
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('sessions')
  @Header('Cache-Control', 'no-store')
  async start(@Body() body: Scan) {
    await this.service.preview(body.code, body.slug);
    throw new GoneException('Refresh the menu for staff verification');
  }
  @RequiresDining() @Get('access') access(@CurrentDining() s: DiningContext) {
    return this.service.authorize(s);
  }
  @RequiresDining()
  @Get('session')
  @Header('Cache-Control', 'no-store')
  current(@CurrentDining() session: DiningContext) {
    return session;
  }
}

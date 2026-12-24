import { MenuAI } from './ai';
import { ThrottlerModule } from '@nestjs/throttler';
import { BulkMenu } from './bulk';
import {
  Controller,
  Module,
  Get,
  Patch,
  Post,
  Delete,
  HttpCode,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DatabaseModule } from '../../database/database.module';
import { Page } from '../../common/input';
import { Roles, CurrentTenant } from '../auth';
import { MenuService } from './service';
import { MenuRepository } from './repository';
import { CategoryInput, ItemInput, EditItem, ItemQuery } from './dto';

const Manage = () => Roles('RESTAURANT_OWNER', 'MANAGER');
@ApiBearerAuth()
@ApiTags('Menu')
@Controller('menu')
class MenuController {
  constructor(private service: MenuService) {}
  @Get('categories') categories(
    @CurrentTenant() t: string,
    @Query() page: Page,
  ) {
    return this.service.categories(t, page);
  }
  @Get('categories/:id') category(
    @CurrentTenant() t: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.category(t, id);
  }
  @Manage() @Post('categories') addCategory(
    @CurrentTenant() t: string,
    @Body() body: CategoryInput,
  ) {
    return this.service.addCategory(t, body.name);
  }
  @Manage() @Patch('categories/:id') rename(
    @CurrentTenant() t: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CategoryInput,
  ) {
    return this.service.rename(t, id, body.name);
  }
  @Manage() @Delete('categories/:id') @HttpCode(204) removeCategory(
    @CurrentTenant() t: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.removeCategory(t, id);
  }
  @Get('items') items(@CurrentTenant() t: string, @Query() q: ItemQuery) {
    return this.service.items(t, q);
  }
  @Get('items/:id') item(
    @CurrentTenant() t: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.item(t, id);
  }
  @Manage() @Post('items') addItem(
    @CurrentTenant() t: string,
    @Body() body: ItemInput,
  ) {
    return this.service.addItem(t, body);
  }
  @Manage() @Patch('items/:id') editItem(
    @CurrentTenant() t: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: EditItem,
  ) {
    return this.service.editItem(t, id, body);
  }
  @Manage() @Delete('items/:id') @HttpCode(204) removeItem(
    @CurrentTenant() t: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.removeItem(t, id);
  }
}
@Module({
  imports: [
    DatabaseModule,
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 12 }]),
  ],
  controllers: [MenuController, BulkMenu, MenuAI],
  providers: [MenuService, MenuRepository],
  exports: [MenuService],
})
export class MenuModule {}
export { MenuService };
export { priceChoice, variantKey } from './options';
